-- Read-only schema checks. Also included inside setup.sql's transaction.
do $$
declare
 required record;
 actual_type text;
 relation_id regclass;
begin
 if to_regclass('public.vendor_orders') is null or not exists (
   select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='order_number'
 ) then raise exception 'Monthly vendor order schema is missing'; end if;
 for required in
  select * from (values
   ('purchase_order_month_numbers','purchase_order_id','uuid'),('purchase_order_month_numbers','order_month','date'),('purchase_order_month_numbers','order_number','integer'),('purchase_orders','deleted_at','timestamp with time zone'),('purchase_orders','notes','text'),('purchase_orders','shipping_percent','numeric(7,2)'),('purchase_orders','exchange_rate','numeric(12,4)'),('purchase_orders','updated_at','timestamp with time zone'),('purchase_orders','id','uuid'),('purchase_orders','code','text'),('products','purchase_order_id','uuid'),('sku_reservations','product_id','uuid'),('vendors','id','uuid'),('vendors','name','text'),('vendors','pseudo_code','text'),('vendors','active','boolean'),('vendors','created_at','timestamp with time zone'),
   ('product_types','id','uuid'),('product_types','name','text'),('product_types','active','boolean'),('product_types','created_at','timestamp with time zone'),('products','product_type_id','uuid'),
   ('invoice_settings','id','integer'),('invoice_settings','profile','text'),('invoices','id','uuid'),('invoices','invoice_number','text'),('invoices','items','jsonb'),('invoices','seller','text'),('invoices','customer_data','text'),('invoices','customer_name_index','text[]'),('invoices','privacy_redacted_at','timestamp with time zone'),('invoices','total_gbp','numeric(20,2)'),('invoice_deliveries','id','uuid'),('invoice_deliveries','request_token','uuid'),('invoice_deliveries','invoice_id','uuid'),('invoice_deliveries','status','text'),('invoice_deliveries','recipient','text'),('invoice_deliveries','recipient_hash','text'),('invoice_deliveries','consent_confirmed_at','timestamp with time zone'),('invoices','request_token','uuid'),('invoices','payload_hash','text'),('invoices','invoice_date','date'),('invoices','due_date','date'),('invoices','status','text'),
   ('settings','id','integer'),('settings','exchange_rate','numeric(12,4)'),
   ('products','id','uuid'),('products','item_name','text'),('products','description','text'),('products','vendor_id','uuid'),('products','entry_date','date'),
   ('products','price_inr','numeric(12,2)'),('products','quantity','integer'),('products','discount_percent','numeric(5,2)'),('products','shipping_percent','numeric(6,2)'),
   ('products','exchange_rate','numeric(12,4)'),('products','photo_key','text'),('products','total_before_discount','numeric(16,2)'),('products','total_after_discount','numeric(16,2)'),
   ('products','shipping_amount','numeric(16,2)'),('products','final_total_inr','numeric(16,2)'),('products','batch_gbp','numeric(20,2)'),('products','unit_gbp','numeric(20,2)'),('products','retail_gbp','numeric(20,2)'),
   ('products','created_at','timestamp with time zone'),('products','updated_at','timestamp with time zone'),('products','sku','text'),('products','barcode_svg','text'),
   ('sku_reservations','token','uuid'),('sku_reservations','sku','text'),('sku_reservations','vendor_id','uuid'),('sku_reservations','unit_gbp','numeric(20,2)'),
   ('sku_reservations','exchange_rate','numeric(12,4)'),('sku_reservations','barcode_svg','text'),('sku_reservations','redeemed','boolean'),('sku_reservations','created_at','timestamp with time zone'),
   ('login_limits','key','text'),('login_limits','attempts','integer'),('login_limits','window_start','timestamp with time zone')
  ) as expected(table_name,column_name,column_type)
 loop
  select format_type(a.atttypid,a.atttypmod) into actual_type
   from pg_attribute a
   where a.attrelid=to_regclass('public.'||required.table_name)
    and a.attname=required.column_name and a.attnum>0 and not a.attisdropped;
  if actual_type is distinct from required.column_type then
   raise exception 'Schema mismatch: %.% requires %, found %',required.table_name,required.column_name,required.column_type,coalesce(actual_type,'missing');
  end if;
 end loop;

 for required in select unnest(array['vendors','product_types','settings','products','sku_reservations','login_limits','invoice_settings','invoices','invoice_deliveries']) as table_name loop
  relation_id:=to_regclass('public.'||required.table_name);
  if not exists(select 1 from pg_constraint where conrelid=relation_id and contype='p') then
   raise exception 'Missing primary key on %',required.table_name;
  end if;
  if not exists(select 1 from pg_class where oid=relation_id and relrowsecurity) then
   raise exception 'Row-level security is disabled on %',required.table_name;
  end if;
 end loop;

 for required in select * from (values
  ('invoice_deliveries','invoice_id','invoices'),('products','vendor_id','vendors'),('products','product_type_id','product_types'),('products','sku','sku_reservations'),('sku_reservations','vendor_id','vendors')
 ) as expected(table_name,column_name,parent_table) loop
  if not exists(
   select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
   where c.contype='f' and c.conrelid=to_regclass('public.'||required.table_name)
    and c.confrelid=to_regclass('public.'||required.parent_table) and a.attname=required.column_name and c.convalidated
  ) then raise exception 'Missing foreign key: %.% -> %',required.table_name,required.column_name,required.parent_table;end if;
 end loop;

 for required in select * from (values
  ('invoices_request_token_key',true),('invoices_invoice_number_key',true),('invoices_date_idx',false),('invoice_deliveries_request_token_key',true),('invoice_deliveries_invoice_idx',false),('vendors_name_unique',true),('products_photo_unique',true),('products_sku_unique',true),
  ('vendors_pseudo_code_unique',true),('product_types_name_unique',true),('products_product_type_idx',false),
  ('sku_reservations_token_key',true),('products_vendor_date_idx',false),('products_date_idx',false)
 ) as expected(index_name,must_be_unique) loop
  if not exists(select 1 from pg_index where indexrelid=to_regclass('public.'||required.index_name) and indisvalid and indisready and (not required.must_be_unique or indisunique)) then
   raise exception 'Missing or invalid index: %',required.index_name;
  end if;
 end loop;

 for required in select * from (values
  ('product_price_calculation','calculate_product_prices()'),('product_identity_guard','protect_product_identity()'),('product_type_guard','validate_product_type()')
 ) as expected(trigger_name,function_signature) loop
  if not exists(select 1 from pg_trigger where tgrelid='public.products'::regclass and tgname=required.trigger_name and tgenabled in ('O','A') and tgfoid=to_regprocedure('public.'||required.function_signature)) then
   raise exception 'Missing or disabled product trigger: %',required.trigger_name;
  end if;
 end loop;
 if not exists(select 1 from pg_trigger where tgrelid='public.invoices'::regclass and tgname='invoice_calculation_guard' and tgenabled in ('O','A') and tgfoid=to_regprocedure('public.calculate_invoice()')) then raise exception 'Missing invoice pricing/identity trigger';end if;
 if not exists(select 1 from invoice_settings where id=1) then raise exception 'Missing invoice settings';end if;
 if to_regprocedure('public.consume_login_attempt(text)') is null then raise exception 'Missing persistent login limiter';end if;
 if not exists(select 1 from public.settings where id=1) then raise exception 'Missing settings singleton';end if;
 if not exists(select 1 from pg_attribute where attrelid='public.vendors'::regclass and attname='pseudo_code' and attnotnull)
  or not exists(select 1 from pg_constraint where conrelid='public.vendors'::regclass and conname='vendors_pseudo_code_check' and convalidated)
  or exists(select 1 from public.vendors where pseudo_code is null or pseudo_code !~ '^[A-Z0-9]{3}$') then
  raise exception 'Vendor codes must be present and valid';
 end if;

 if exists(
  select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.oid=any(array[to_regprocedure('public.consume_login_attempt(text)'),to_regprocedure('public.calculate_product_prices()'),to_regprocedure('public.protect_product_identity()'),to_regprocedure('public.validate_product_type()'),to_regprocedure('public.calculate_invoice()')])
   and a.grantee=0 and a.privilege_type='EXECUTE'
 ) then raise exception 'Public execution is enabled on an app function';end if;
end $$;

-- The schema status is separate from values that you set in the app's Settings.
select 'schema verified' as schema_status,current_database() as database_name,current_user as sql_role,
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('vendors','product_types','settings','products','sku_reservations','login_limits','invoice_settings','invoices','invoice_deliveries') and c.relkind='r') as app_tables,
 (select exchange_rate from public.settings where id=1) as configured_inr_per_gbp,
 (select count(*) from public.vendors where active) as active_vendors,
 (select count(*) from public.product_types where active) as active_product_types,
 (select count(*) from public.products where sku is null or barcode_svg is null) as products_needing_sku_backfill;

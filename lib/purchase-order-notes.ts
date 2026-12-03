export const updatePurchaseOrderNotesSql="update purchase_orders set notes=$2,updated_at=clock_timestamp() where id=$1 and deleted_at is null and updated_at=$3 returning *";

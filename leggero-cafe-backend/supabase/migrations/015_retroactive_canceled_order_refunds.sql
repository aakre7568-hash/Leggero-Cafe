do $$
declare
  v_order public.orders%rowtype;
  v_sale public.sales%rowtype;
  v_sale_paid_amount numeric(12, 2);
  v_completed_payment_amount numeric(12, 2);
  v_refund_sale_number text;
  v_refund_number text;
begin
  for v_order in
    select *
    from public.orders
    where status = 'cancelled'
  loop
    for v_sale in
      select *
      from public.sales
      where order_id = v_order.id
      order by created_at
    loop
      select coalesce(sum(p.amount), 0)
      into v_completed_payment_amount
      from public.payments p
      where p.sale_id = v_sale.id
        and p.status = 'completed';

      v_sale_paid_amount := greatest(
        coalesce(v_sale.paid_amount, 0),
        coalesce(v_completed_payment_amount, 0)
      );

      if v_sale_paid_amount > 0.01 then
        v_refund_sale_number :=
          'REFUND-' || v_order.order_number || '-' || substr(v_sale.id::text, 1, 8);
        v_refund_number :=
          'REF-' || v_order.order_number || '-' || substr(v_sale.id::text, 1, 8);

        update public.sales
        set payment_status = 'refunded',
          updated_at = now()
        where id = v_sale.id;

        insert into public.sales (
          sale_number,
          branch_id,
          order_id,
          customer_id,
          cashier_id,
          sale_type,
          subtotal,
          discount_amount,
          tax_amount,
          tip_amount,
          total_amount,
          paid_amount,
          change_amount,
          payment_status,
          status,
          notes,
          sold_at
        ) values (
          v_refund_sale_number,
          v_sale.branch_id,
          v_order.id,
          v_sale.customer_id,
          v_sale.cashier_id,
          v_sale.sale_type,
          -v_sale_paid_amount,
          0,
          0,
          0,
          -v_sale_paid_amount,
          -v_sale_paid_amount,
          0,
          'refunded',
          'completed',
          'Retroactive refund for cancelled order ' || v_order.order_number,
          now()
        )
        on conflict (sale_number) do nothing;

        insert into public.refunds (
          refund_number,
          sale_id,
          branch_id,
          total_amount,
          reason,
          status,
          refunded_at
        ) values (
          v_refund_number,
          v_sale.id,
          v_sale.branch_id,
          v_sale_paid_amount,
          'Retroactive refund for cancelled order',
          'completed',
          now()
        )
        on conflict (refund_number) do nothing;
      elsif v_sale.status <> 'voided' then
        update public.sales
        set status = 'voided',
          updated_at = now()
        where id = v_sale.id;
      end if;
    end loop;
  end loop;
end;
$$;

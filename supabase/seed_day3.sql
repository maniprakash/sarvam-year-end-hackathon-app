insert into public.abandoned_carts
  (id, customer_name, phone, preferred_language, items, cart_total, status)
values
  ('10000000-0000-4000-8000-000000000004', 'Anusha Rao', '+919000000004', 'kn-IN',
   '[{"name":"Mysore silk scarf","qty":1,"price":1299},{"name":"Sandalwood soap","qty":2,"price":120}]',
   1539, 'pending'),
  ('10000000-0000-4000-8000-000000000005', 'Sai Reddy', '+919000000005', 'te-IN',
   '[{"name":"Stainless steel lunch box","qty":1,"price":749},{"name":"Water bottle","qty":2,"price":299}]',
   1347, 'pending'),
  ('10000000-0000-4000-8000-000000000006', 'Meera Nair', '+919000000006', 'ml-IN',
   '[{"name":"Coconut hair oil","qty":2,"price":275},{"name":"Cotton bath towel","qty":1,"price":599}]',
   1149, 'pending'),
  ('10000000-0000-4000-8000-000000000007', 'Rupam Das', '+919000000007', 'as-IN',
   '[{"name":"Assam tea 500 g","qty":1,"price":499},{"name":"Ceramic tea mug","qty":2,"price":249}]',
   997, 'pending'),
  ('10000000-0000-4000-8000-000000000008', 'Ananya Mohanty', '+919000000008', 'od-IN',
   '[{"name":"Handloom cotton saree","qty":1,"price":2199},{"name":"Cotton tote bag","qty":1,"price":349}]',
   2548, 'pending')
on conflict (id) do nothing;

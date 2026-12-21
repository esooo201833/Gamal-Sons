update public.site_content
set content = jsonb_set(content, '{products}', (
  select jsonb_agg(case when p->>'subcategory'='abaya-reception' and p->>'image' in ('https://m.media-amazon.com/images/I/61xG5IcN4+L.jpg','https://m.media-amazon.com/images/I/61mhQiRZ-aL.jpg','https://m.media-amazon.com/images/I/61BHctMgcwL.jpg','https://m.media-amazon.com/images/I/61x1W9P97yL.jpg','https://m.media-amazon.com/images/I/61zRpKgkP+L.jpg','https://m.media-amazon.com/images/I/61fMqst5oIL.jpg','https://m.media-amazon.com/images/I/61oQh7KtnhL.jpg','https://m.media-amazon.com/images/I/61RGftpyJdL.jpg','https://m.media-amazon.com/images/I/61DpE4hx0eL.jpg','https://m.media-amazon.com/images/I/61EHbEubvpL.jpg','https://m.media-amazon.com/images/I/61J0l7X6QiL.jpg','https://m.media-amazon.com/images/I/61Dj4gkE7YL.jpg','https://m.media-amazon.com/images/I/61UJ5kyfBbL.jpg','https://m.media-amazon.com/images/I/61Fh4F0eLeL.jpg')
    then jsonb_set(jsonb_set(p,'{category}','"isdaal"'),'{subcategory}','null') else p end order by ord)
  from jsonb_array_elements(content->'products') with ordinality as e(p,ord)))
where id='main';
select count(*) filter (where p->>'subcategory'='abaya-reception') as reception,
 count(*) filter (where p->>'category'='isdaal') as isdaal, count(*) as total
from public.site_content, jsonb_array_elements(content->'products') p where id='main';
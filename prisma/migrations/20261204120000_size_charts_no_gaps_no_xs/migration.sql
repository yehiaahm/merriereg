-- Data fix for the two owner-supplied size charts (see scripts/size-chart-data.mjs):
-- drop the XS row (MERRIER doesn't make XS) and close the height gaps between
-- rows, so 160, 176 and 189 cm each land in a size. Only touches a chart that
-- still has its original XS row, so a chart an admin has already edited by
-- hand is left alone.

UPDATE "SizeChart"
SET "sizes" = '[
  {"size":"S","measurements":{"HEIGHT":{"min":120,"max":167},"CHEST":{"min":61,"max":61},"LENGTH":{"min":62.3,"max":62.3}}},
  {"size":"M","measurements":{"HEIGHT":{"min":168,"max":176},"CHEST":{"min":62.3,"max":62.3},"LENGTH":{"min":64.8,"max":64.8}}},
  {"size":"L","measurements":{"HEIGHT":{"min":177,"max":189},"CHEST":{"min":66.04,"max":66.04},"LENGTH":{"min":68.58,"max":68.58}}},
  {"size":"XL","measurements":{"HEIGHT":{"min":190,"max":230},"CHEST":{"min":69,"max":69},"LENGTH":{"min":72.4,"max":72.4}}}
]'::jsonb,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "name" = 'Hoodie (height suggestion)'
  AND "sizes" @> '[{"size":"XS"}]'::jsonb;

UPDATE "SizeChart"
SET "sizes" = '[
  {"size":"S","measurements":{"HEIGHT":{"min":120,"max":167},"WAIST":{"min":71.12,"max":71.12},"LENGTH":{"min":96.52,"max":96.52}}},
  {"size":"M","measurements":{"HEIGHT":{"min":168,"max":181},"WAIST":{"min":76.2,"max":76.2},"LENGTH":{"min":104.14,"max":104.14}}},
  {"size":"L","measurements":{"HEIGHT":{"min":182,"max":190},"WAIST":{"min":83.82,"max":83.82},"LENGTH":{"min":110.5,"max":110.5}}},
  {"size":"XL","measurements":{"HEIGHT":{"min":191,"max":230},"WAIST":{"min":88.9,"max":88.9},"LENGTH":{"min":114.3,"max":114.3}}}
]'::jsonb,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "name" = 'Sweats / Sweatpants (height suggestion)'
  AND "sizes" @> '[{"size":"XS"}]'::jsonb;

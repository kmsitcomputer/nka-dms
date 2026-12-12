-- +goose Up
ALTER TABLE sales_routes
    ADD COLUMN source_template_id UUID REFERENCES sales_route_templates(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX uq_sales_routes_template_date
    ON sales_routes(source_template_id, route_date)
    WHERE source_template_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS uq_sales_routes_template_date;
ALTER TABLE sales_routes DROP COLUMN IF EXISTS source_template_id;

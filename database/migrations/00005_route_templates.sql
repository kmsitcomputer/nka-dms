-- +goose Up
CREATE TABLE sales_route_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sales_route_template_days (
    template_id UUID NOT NULL REFERENCES sales_route_templates(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    PRIMARY KEY (template_id, day_of_week)
);

CREATE TABLE sales_route_template_stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL REFERENCES sales_route_templates(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customers(id),
    stop_order INT NOT NULL CHECK (stop_order > 0),
    UNIQUE (template_id, customer_id),
    UNIQUE (template_id, stop_order)
);

CREATE INDEX idx_route_templates_branch ON sales_route_templates(branch_id, is_active);

-- +goose Down
DROP TABLE IF EXISTS sales_route_template_stops, sales_route_template_days, sales_route_templates;

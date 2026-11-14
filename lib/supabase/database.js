import { supabase } from "./client";

const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "in"];

function applyFilters(query, where = {}) {
  for (const [column, condition] of Object.entries(where)) {
    if (condition === null) {
      query = query.is(column, null);
      continue;
    }
    const isOperatorObject =
      typeof condition === "object" && !Array.isArray(condition);
    if (!isOperatorObject) {
      query = query.eq(column, condition);
      continue;
    }
    for (const [operator, value] of Object.entries(condition)) {
      if (!OPERATORS.includes(operator)) {
        throw new Error(`Unsupported filter operator "${operator}"`);
      }
      query = query[operator](column, value);
    }
  }
  return query;
}

function requireFilters(where, action) {
  if (!where || Object.keys(where).length === 0) {
    throw new Error(`Refusing to ${action} rows without a "where" filter`);
  }
}

export async function insertRow(table, values) {
  const { error } = await supabase
    .from(table)
    .insert(values);
  if (error) throw error;
}

export async function selectRow(table, { columns = "*", where = {} } = {}) {
  const query = applyFilters(
    supabase.from(table).select(columns),
    where
  );
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

export async function selectRows(
  table,
  { columns = "*", where = {}, orderBy, limit } = {}
) {
  let query = applyFilters(
    supabase.from(table).select(columns),
    where
  );
  if (orderBy) query = query.order(orderBy.column, {
    ascending: orderBy.ascending ?? true
  });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function rowExists(table, where = {}) {
  const row = await selectRow(table, {
    columns: Object.keys(where)[0] ?? "*",
    where
  });
  return row !== null;
}

export async function updateRows(table, values, where) {
  requireFilters(where, "update");
  const { error } = await applyFilters(
    supabase.from(table).update(values),
    where
  );
  if (error) throw error;
}

export async function deleteRows(table, where) {
  requireFilters(where, "delete");
  const { error } = await applyFilters(
    supabase.from(table).delete(),
    where
  );
  if (error) throw error;
}

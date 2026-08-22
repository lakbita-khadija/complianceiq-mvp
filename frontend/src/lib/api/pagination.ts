/**
 * `Page<T>` on the wire — identical envelope for every list endpoint
 * (`/findings`, `/scores`), per `presentation/schemas.py::PageResponse`.
 * Defined once, generically, rather than redeclared per resource.
 */
export interface PageResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

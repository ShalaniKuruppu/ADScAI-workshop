# Workshop spec

## Feature
Pre-order with pickup time slots.

## Problem statement
Students cannot reserve a pickup time. They either wait in unpredictable lines or their food is ready too early and sits out. The goal is to let students pre-order and choose a 15-minute pickup window so food is fresh and queues are shorter.

## Goals
- Allow users to place an order for a future pickup window.
- Make pickup timing explicit in the order flow and in order status.
- Reduce time-in-line uncertainty for users.

## Non-goals
- Real-time wait time prediction.
- Live inventory or stock counters.
- Multi-restaurant or multi-location scheduling.

## User stories
- As a student, I can pick a 15-minute pickup window (e.g. 12:30-12:45) when I place an order.
- As a student, I can see my pickup window on the order confirmation and order history.
- As a student, I can only choose valid windows (not in the past, not fully booked).
- As staff, I can see the pickup window on each incoming order.

## UX flow
1. User selects items from the menu.
2. User chooses a pickup window from a list of available 15-minute slots.
3. User places the order and sees a confirmation screen with the pickup window.
4. Order appears in history with the pickup window and status.

## Functional requirements
- Generate pickup windows in 15-minute increments for the next 2 hours.
- Pickup windows should align to fixed quarter-hour boundaries (e.g. 12:00-12:15, 12:15-12:30).
- A slot is selectable only if it starts at least 10 minutes after the server's current time.
- A slot is disabled if capacity is reached.
- Pickup windows should only be generated during canteen operating hours.
- If no pickup windows are available, checkout should show a clear message and prevent order submission.
- Store pickup window start and end time on the order.
- Expose pickup window in order APIs and UI.
- Pickup window selection is required for pre-orders in the MVP.

## Data model
Add fields to Order:
- pickupWindowStart: datetime
- pickupWindowEnd: datetime
- pickupWindowLabel: string (e.g. "12:30-12:45")

Notes:
- Store pickupWindowStart and pickupWindowEnd in UTC.
- Display pickup windows in campus/canteen local time.
- pickupWindowLabel may be computed from start/end unless a stored historical display label is needed.

Add configuration:
- pickupWindowMinutes: number (default 15)
- pickupWindowHorizonMinutes: number (default 120)
- pickupWindowCapacity: number (max orders per slot, default 8)
- pickupWindowMinimumLeadMinutes: number (default 10)
- canteenOperatingHours: schedule config used to avoid generating closed-hour slots

## API changes
- POST /api/orders: accept pickupWindowStart and pickupWindowEnd.
- GET /api/orders: return pickupWindowStart, pickupWindowEnd, and display label.
- GET /api/pickup-windows: return available pickup windows for checkout.

Suggested GET /api/pickup-windows response fields:
- start: datetime
- end: datetime
- label: string
- capacity: number
- remainingCapacity: number
- selectable: boolean
- disabledReason: string | null

Suggested order validation errors:
- 400 INVALID_PICKUP_WINDOW when the submitted window is malformed, outside the horizon, outside operating hours, or too soon.
- 409 PICKUP_WINDOW_FULL when the submitted window was valid but reached capacity before order creation.

## Validation rules
- pickupWindowStart < pickupWindowEnd.
- pickupWindowStart is at least 10 minutes in the future.
- pickupWindowStart and pickupWindowEnd match a generated 15-minute slot.
- Slot is within canteen operating hours.
- Slot capacity is not exceeded.
- Use server time for all validation.
- Capacity checks must happen transactionally when the order is created to handle race conditions.

Capacity semantics:
- Confirmed and active orders count against slot capacity.
- Cancelled or rejected orders should not count against slot capacity.
- If an order is cancelled, its slot capacity should be released.

## Edge cases
- User tries to submit a slot that just filled up.
- User clocks are off; use server time for validation.
- No available slots in the next 2 hours.
- Current time is near a quarter-hour boundary.
- Current time is near canteen closing time.
- Generated 2-hour horizon crosses into the next calendar day.
- User refreshes checkout after slots have changed.
- Existing order is cancelled after reserving a slot.

## Success metrics
- 30%+ of orders use pickup windows.
- Average pickup wait time decreases.
- Fewer complaints about long or unpredictable lines.

## Out of scope for MVP
- Notifications when food is ready.
- Payments and refunds.
- Admin slot management UI.
- User-initiated pickup window changes after ordering.
- Staff override or manual reassignment of pickup windows.

## Staff view
- Staff can see pickup window start, end, and label on each incoming order.
- Staff order lists should support sorting or grouping by pickup window.
- Staff should be able to distinguish current, upcoming, and overdue pickup windows.
- Staff capacity management and manual slot editing are out of scope for MVP.

## Open questions
- What should capacity be per slot for this canteen?
- Do we allow same-minute pickup windows (e.g. within 5 minutes)?
- Should users be able to change their pickup window after ordering?
- What are the canteen operating hours for slot generation?
- Should the UI show remaining capacity, or only whether a slot is selectable?
- Should pickup windows be available for all menu items, or do some items require longer prep time?
- Should orders without pickup windows still be allowed as non-pre-order / ASAP orders?

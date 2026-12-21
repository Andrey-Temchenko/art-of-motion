# Art of Motion

A studio site where clients book places on scheduled workouts in the clubs and admins run the schedule.

## People

**Client**:
A person who books places on slots.
_Avoid_: User, customer, member

**Admin**:
A person who runs the schedule; an admin may also book places like a client.
_Avoid_: Manager, staff

## Schedule

**Workout**:
A kind of training that a slot offers, from a fixed list.
_Avoid_: Workout type, discipline

**Slot**:
One workout at one club at one fixed time, with a limited number of places.
_Avoid_: Session, class, lesson

**Bookable**:
A slot that is still scheduled and has not started yet.
_Avoid_: Available, open

**Full**:
A bookable slot whose every place is taken.
_Avoid_: Sold out, closed

**Overlap**:
Two slots that are not cancelled and share any moment of time, at any club; the schedule never holds an overlap.
_Avoid_: Conflict, clash

**Slot cancellation**:
An admin calling off a whole slot before it starts, which cancels every booking on it.
_Avoid_: Slot deletion

**Template**:
A weekly rule (weekday, start time, workout, club and period) from which an admin creates slots.
_Avoid_: Recurring slot, series

**Occurrence**:
One day on which an active template offers a slot that has not been created yet; it is not a slot and cannot be booked.
_Avoid_: Session, upcoming slot

**Confirming an occurrence**:
An admin creating the slot that a template offers for one day. That day is then settled for the template, even if the slot is later moved or cancelled.
_Avoid_: Materialization, confirmation (alone, it reads as a booking's status)

## Bookings

**Booking**:
A client's place on a slot.
_Avoid_: Reservation, enrollment

**Rebooking**:
A client booking a slot again after cancelling their booking on it.
_Avoid_: Restore, reactivation

**Cancellation**:
A client or an admin calling off one booking.
_Avoid_: Unbooking, deletion

**Lost place**:
A booking cancelled by the cancellation of its slot; an admin warns these clients by hand.
_Avoid_: Affected booking

**Cancellation deadline**:
The moment before a slot's start after which a client may no longer cancel their booking; it does not bind admins.
_Avoid_: Cancellation window, cutoff

**Started**:
A slot that has already begun, or a booking on such a slot.
_Avoid_: Completed (that word belongs to the slot's own status), past

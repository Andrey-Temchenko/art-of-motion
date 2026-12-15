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

**Slot**:
One workout at one club at one fixed time, with a limited number of places.
_Avoid_: Session, class, lesson

**Bookable**:
A slot that is still scheduled and has not started yet.
_Avoid_: Available, open

**Overlap**:
Two slots that are not cancelled and share any moment of time, at any club; the schedule never holds an overlap.
_Avoid_: Conflict, clash

**Slot cancellation**:
An admin calling off a whole slot, which cancels every booking on it.
_Avoid_: Slot deletion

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

**Cancellation deadline**:
The moment before a slot's start after which a client may no longer cancel their booking; it does not bind admins.
_Avoid_: Cancellation window, cutoff

**Started**:
A booking whose slot has already begun.
_Avoid_: Completed (that word belongs to the slot's own status), past

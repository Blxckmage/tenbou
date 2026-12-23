# Tenbou

A riichi mahjong score tracker whose compass can be shared live across the phones at the table.

## Language

**Game**:
One hanchan's score state: round, dealer, repeats, scores, riichi sticks, and house rules.
_Avoid_: Match, session, scoreboard

**Compass**:
The screen showing every Seat's score and the current round state.
_Avoid_: Scoreboard, tracker

**Calculator**:
The han and fu tool for scoring a single hand. It belongs to one Client and is never shared.
_Avoid_: Scorer, counter

**Seat**:
One player position in a Game, with a wind and a score. Exactly three (sanma) or four (yonma).
_Avoid_: Player, user, position

**Client**:
One phone connected to a Room. Any number may connect, and a Client is not a Seat.
_Avoid_: Player, device, user

**Room**:
A shared, live Game that Clients join by code. A Room holds exactly one Game.
_Avoid_: Table, session, lobby

**Room Code**:
The short code that identifies a Room and grants access to it. Holding it lets a Client join; it is not a Client identity.
_Avoid_: Password, PIN, token

**Rebind token**:
The unguessable secret welcomed to one Client with its ClientId. A returning Client presents the pair to reclaim that identity after a disconnect or restart. Never broadcast, and never a Nickname.
_Avoid_: Room Code, password, ClientId

**Pen**:
The exclusive right to change a Room's Game. Held by at most one Client at a time.
_Avoid_: Lock, turn, control, host

**Viewer**:
A Client in a Room that does not hold the Pen.
_Avoid_: Spectator, guest

**Take over**:
A Viewer claiming the Pen from its current holder.
_Avoid_: Steal, claim, request

**Nickname**:
The required, device-remembered label a Client shows in the presence list and while holding the Pen. Not an account, not a Seat, and no permission.
_Avoid_: Username, account, player name

**Version**:
The revision counter of a Room's Game. A write is only accepted against the current Version.
_Avoid_: Revision, sequence, timestamp

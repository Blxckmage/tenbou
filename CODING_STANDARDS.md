# Coding standards

Read during code review. These are judgement calls a linter cannot enforce; mechanical rules stay in `.oxlintrc.json` and `tsc`.

## Tests at a seam

Drive the seam with the exact message shapes production Clients send. A test that omits a field every real Client includes can pass while the real path fails.

Assert on what the seam exposes — messages a Client receives, values a public method returns — with expected values from the spec or a worked example. Fixture plumbing such as test stores, queues and gates controls the scenario; it is not evidence of behaviour.

## Where message-type policy lives

`handleRoomMessage` owns the rules for each message type, including Pen and Version decisions. The transport layer parses and delivers only. When a new condition is needed, pass it into the handler rather than deciding in the transport.

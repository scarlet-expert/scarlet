#!/bin/sh
# The staged engine is shared with the server and native UI. Declare its public
# entry APIs explicitly instead of suppressing dead-code findings or deleting APIs.
set -eu
cd "$(dirname "$0")/.."

blood lint --dead \
  --entry app.expert.forward_chain_traced \
  --entry app.expert.prove_goal \
  --entry app.expert.golden_fixture \
  --entry app.expert.golden_fixture_retracted

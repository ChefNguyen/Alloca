#!/usr/bin/env bash
# Only accept a trusted script or encrypted data. SSM retains the submitted command.
set -euo pipefail
params=$(jq -Rs '{commands:[.],executionTimeout:["420"]}')
id=$(aws ssm send-command --instance-ids "$EC2_INSTANCE_ID" \
    --document-name AWS-RunShellScript --parameters "$params" \
    --query Command.CommandId --output text)
for attempt in {1..90}; do
    status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$EC2_INSTANCE_ID" \
        --query Status --output text 2>/dev/null) || status=Pending
    case "$status" in
        Success)
            aws ssm get-command-invocation --command-id "$id" --instance-id "$EC2_INSTANCE_ID" \
                --query StandardOutputContent --output text
            exit 0 ;;
        Failed|Cancelled|TimedOut|Cancelling)
            aws ssm get-command-invocation --command-id "$id" --instance-id "$EC2_INSTANCE_ID" \
                --query '{Status:StatusDetails,Code:ResponseCode}' >&2
            echo "Deployment command $id failed" >&2
            exit 1 ;;
    esac
    sleep 5
done
echo "Timed out waiting for Systems Manager command $id" >&2
exit 1

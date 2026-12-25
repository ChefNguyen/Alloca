# Automatic production deployment

## Goal

Deploy Alloca after CI passes for the current commit on main.

## In scope

Trigger the existing AWS and Cloudflare workflow after CI completes for a push to main. Keep the manual dispatch from main and the aws-demo environment protection.

## Out of scope

Changing infrastructure, release credentials, database migrations or the deployment target.

## Acceptance criteria

- A successful push CI run for the current main commit starts deployment on that commit.
- Failed, cancelled, pull request, other-branch and superseded CI runs cannot deploy.
- Manual dispatch from main still works. Deployments remain serialized.

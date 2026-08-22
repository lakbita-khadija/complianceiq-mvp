"""Gate for the AWS integration suite.

These tests exercise the REAL AWS collector against a REAL,
Terraform-provisioned AWS account (terraform/aws/) — unlike everything
under tests/unit/, which never touches AWS. They only run when
explicitly enabled, so `pytest tests/` and CI stay credential-free by
default; running the full suite with `pytest tests/ -q` will show these
as skipped, not failed, absent that opt-in.

To run this suite for real:

    cd terraform/aws/environments/test
    terraform apply
    export COMPLIANCEIQ_AWS_INTEGRATION_TESTS=1
    export COMPLIANCEIQ_TEST_TENANT_ID=complianceiq-test-tenant
    export COMPLIANCEIQ_TEST_REGION=$(terraform output -raw -state=terraform.tfstate ... )  # or just your configured aws_region
    export COMPLIANCEIQ_TEST_COMPLIANT_BUCKET=$(terraform output -raw compliant_bucket_name)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_BUCKET=$(terraform output -raw noncompliant_bucket_name)
    export COMPLIANCEIQ_TEST_COMPLIANT_SG_ID=$(terraform output -raw compliant_security_group_id)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_SG_ID=$(terraform output -raw noncompliant_security_group_id)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_IAM_USER=$(terraform output -raw noncompliant_iam_user_name)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_FULL_ADMIN_IAM_USER=$(terraform output -raw noncompliant_full_admin_iam_user_name)
    export COMPLIANCEIQ_TEST_COMPLIANT_KMS_KEY_ARN=$(terraform output -raw compliant_kms_key_arn)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_KMS_KEY_ARN=$(terraform output -raw noncompliant_kms_key_arn)
    export COMPLIANCEIQ_TEST_POLICY_PUBLIC_KMS_KEY_ARN=$(terraform output -raw policy_public_kms_key_arn)
    export COMPLIANCEIQ_TEST_CLOUDTRAIL_ARN=$(terraform output -raw cloudtrail_trail_arn)
    export COMPLIANCEIQ_TEST_POLICY_PUBLIC_BUCKET=$(terraform output -raw policy_public_bucket_name)
    export COMPLIANCEIQ_TEST_CHAINED_SG_ID=$(terraform output -raw chained_to_open_security_group_id)
    export COMPLIANCEIQ_TEST_COMPLIANT_EC2_INSTANCE_ID=$(terraform output -raw compliant_ec2_instance_id)
    export COMPLIANCEIQ_TEST_NONCOMPLIANT_EC2_INSTANCE_ID=$(terraform output -raw noncompliant_ec2_instance_id)
    python3 -m pytest tests/integration/aws -q

AWS authentication itself is not read from any of these variables — it
uses the normal AWS credential chain (env vars / profile / assumed
role), exactly like a real scan would (infrastructure/cloud/aws/session.py).
"""

from __future__ import annotations

import os

import pytest

_GATE_ENV_VAR = "COMPLIANCEIQ_AWS_INTEGRATION_TESTS"

REQUIRED_ENV_VARS = (
    "COMPLIANCEIQ_TEST_TENANT_ID",
    "COMPLIANCEIQ_TEST_REGION",
    "COMPLIANCEIQ_TEST_COMPLIANT_BUCKET",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_BUCKET",
    "COMPLIANCEIQ_TEST_COMPLIANT_SG_ID",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_SG_ID",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_IAM_USER",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_FULL_ADMIN_IAM_USER",
    "COMPLIANCEIQ_TEST_COMPLIANT_KMS_KEY_ARN",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_KMS_KEY_ARN",
    "COMPLIANCEIQ_TEST_POLICY_PUBLIC_KMS_KEY_ARN",
    "COMPLIANCEIQ_TEST_CLOUDTRAIL_ARN",
    "COMPLIANCEIQ_TEST_POLICY_PUBLIC_BUCKET",
    "COMPLIANCEIQ_TEST_CHAINED_SG_ID",
    "COMPLIANCEIQ_TEST_COMPLIANT_EC2_INSTANCE_ID",
    "COMPLIANCEIQ_TEST_NONCOMPLIANT_EC2_INSTANCE_ID",
)

#: STEP 9 network + RDS outputs.
#:
#: OPTIONAL, not added to REQUIRED_ENV_VARS, and the distinction is
#: deliberate: an environment applied before STEP 9 has none of these,
#: and promoting them to required would turn "your fixture predates
#: STEP 9" into a hard failure of the whole integration suite. Tests
#: that need them skip individually instead, which reports the gap
#: without hiding the results that are still valid.
#:
#: Populate from `terraform output` in
#: terraform/aws/environments/test:
#:
#:     export COMPLIANCEIQ_TEST_VPC_ID=$(terraform output -raw vpc_id)
#:     export COMPLIANCEIQ_TEST_PUBLIC_SUBNET_ID=$(terraform output -raw public_subnet_id)
#:     export COMPLIANCEIQ_TEST_PRIVATE_SUBNET_ID=$(terraform output -raw private_subnet_id)
#:     export COMPLIANCEIQ_TEST_PUBLIC_ROUTE_TABLE_ID=$(terraform output -raw public_route_table_id)
#:     export COMPLIANCEIQ_TEST_PRIVATE_ROUTE_TABLE_ID=$(terraform output -raw private_route_table_id)
#:     export COMPLIANCEIQ_TEST_INTERNET_GATEWAY_ID=$(terraform output -raw internet_gateway_id)
#:     export COMPLIANCEIQ_TEST_PUBLIC_NETWORK_ACL_ID=$(terraform output -raw public_network_acl_id)
#:     export COMPLIANCEIQ_TEST_PRIVATE_NETWORK_ACL_ID=$(terraform output -raw private_network_acl_id)
#:     export COMPLIANCEIQ_TEST_RDS_INSTANCE_ARN=$(terraform output -raw rds_instance_arn)
OPTIONAL_ENV_VARS = (
    "COMPLIANCEIQ_TEST_VPC_ID",
    "COMPLIANCEIQ_TEST_PUBLIC_SUBNET_ID",
    "COMPLIANCEIQ_TEST_PRIVATE_SUBNET_ID",
    "COMPLIANCEIQ_TEST_PUBLIC_ROUTE_TABLE_ID",
    "COMPLIANCEIQ_TEST_PRIVATE_ROUTE_TABLE_ID",
    "COMPLIANCEIQ_TEST_INTERNET_GATEWAY_ID",
    "COMPLIANCEIQ_TEST_PUBLIC_NETWORK_ACL_ID",
    "COMPLIANCEIQ_TEST_PRIVATE_NETWORK_ACL_ID",
    "COMPLIANCEIQ_TEST_RDS_INSTANCE_ARN",
)


def pytest_collection_modifyitems(config, items):
    if os.environ.get(_GATE_ENV_VAR):
        return

    skip_marker = pytest.mark.skip(
        reason=(
            f"AWS integration tests are opt-in — set {_GATE_ENV_VAR}=1 "
            "(and the terraform-output env vars documented in "
            "tests/integration/aws/conftest.py) after deploying "
            "terraform/aws/environments/test. See "
            "docs/architecture/phase-3-infrastructure.md."
        )
    )
    for item in items:
        if "tests/integration/aws" in str(item.fspath).replace("\\", "/"):
            item.add_marker(skip_marker)


@pytest.fixture(scope="session")
def terraform_outputs() -> dict:
    missing = [name for name in REQUIRED_ENV_VARS if not os.environ.get(name)]
    if missing:
        pytest.fail(
            f"{_GATE_ENV_VAR} is set, but these terraform-output env vars are "
            f"missing: {', '.join(missing)}. See tests/integration/aws/conftest.py."
        )
    outputs = {name: os.environ[name] for name in REQUIRED_ENV_VARS}
    # Present only if the deployed environment includes the STEP 9
    # network and RDS fixture. Absent keys, never empty strings, so a
    # test can ask `in` rather than truth-test a value.
    outputs.update(
        {name: os.environ[name] for name in OPTIONAL_ENV_VARS if os.environ.get(name)}
    )
    return outputs


@pytest.fixture(scope="session")
def step9_outputs(terraform_outputs: dict) -> dict:
    """The STEP 9 network/RDS outputs, or skip if this environment predates them.

    Skipping rather than failing: a pre-STEP-9 fixture is a legitimate
    state, and the rest of the integration suite is still meaningful
    against it.
    """

    missing = [name for name in OPTIONAL_ENV_VARS if name not in terraform_outputs]
    if missing:
        pytest.skip(
            "this deployed environment has no STEP 9 network/RDS fixture "
            f"(missing: {', '.join(missing)}). Re-apply "
            "terraform/aws/environments/test and export the outputs listed "
            "in tests/integration/aws/conftest.py."
        )
    return terraform_outputs

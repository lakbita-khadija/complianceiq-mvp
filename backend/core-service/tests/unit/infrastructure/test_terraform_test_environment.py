"""Static checks over the Terraform test environment (STEP 9).

**Why these exist at all.** `terraform validate` is the natural tool for
most of this, and in this environment it cannot run: the agent proxy
returns 403 for `registry.terraform.io`, so `terraform init` cannot
download the AWS, azurerm or random providers, and without providers
`validate` refuses to start. That is a network policy, not a defect in
the Terraform — but it means a dangling `module.x.output_that_does_not_exist`
would sit in the repository undetected until someone with working
network ran an apply.

So these tests do the subset of `validate`'s job that can be done by
reading the files: cross-module reference integrity, required-variable
wiring, and output forwarding. They are deliberately *not* a Terraform
parser — they are regex checks over a small, known, hand-written tree,
and they would be the wrong tool for arbitrary HCL.

They also pin the properties that make this a *fixture* rather than
just infrastructure:

* no dependency on the account's default VPC, so a finding is
  attributable to this repository rather than to whatever the account
  happened to contain;
* no NAT gateway, which is the one expensive piece of a normal
  public/private VPC;
* the `environment == "test"` guard still refusing every other value;
* the subscription-scope Owner grant still gated behind its own
  explicit opt-in.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
TERRAFORM = REPO_ROOT / "terraform"
AWS = TERRAFORM / "aws"
AZURE = TERRAFORM / "azure"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def declared_outputs(module_dir: Path) -> set[str]:
    """Output names declared anywhere in a module directory."""

    names: set[str] = set()
    for tf in module_dir.glob("*.tf"):
        names.update(re.findall(r'^output\s+"([^"]+)"', read(tf), re.MULTILINE))
    return names


def declared_variables(module_dir: Path) -> dict[str, bool]:
    """Variable name -> whether it has a default (i.e. is optional)."""

    result: dict[str, bool] = {}
    for tf in module_dir.glob("*.tf"):
        text = read(tf)
        for match in re.finditer(r'^variable\s+"([^"]+)"\s*\{', text, re.MULTILINE):
            name = match.group(1)
            # Scan to the matching close brace by tracking depth, so a
            # `default` inside a nested block still counts as this
            # variable's and the next variable's does not.
            depth = 0
            body_start = match.end() - 1
            for index in range(body_start, len(text)):
                if text[index] == "{":
                    depth += 1
                elif text[index] == "}":
                    depth -= 1
                    if depth == 0:
                        body = text[body_start : index + 1]
                        break
            else:  # pragma: no cover - unbalanced HCL would fail fmt first
                body = ""
            result[name] = bool(re.search(r"^\s*default\s*=", body, re.MULTILINE))
    return result


def module_calls(root_file: Path) -> dict[str, dict[str, str]]:
    """`module "name" { ... }` blocks in a root file -> their arguments."""

    text = read(root_file)
    calls: dict[str, dict[str, str]] = {}
    for match in re.finditer(r'^module\s+"([^"]+)"\s*\{', text, re.MULTILINE):
        name = match.group(1)
        depth = 0
        body_start = match.end() - 1
        for index in range(body_start, len(text)):
            if text[index] == "{":
                depth += 1
            elif text[index] == "}":
                depth -= 1
                if depth == 0:
                    body = text[body_start : index + 1]
                    break
        else:  # pragma: no cover
            body = ""
        args = dict(re.findall(r"^\s*([a-z_][a-z0-9_]*)\s*=\s*(.+)$", body, re.MULTILINE))
        calls[name] = args
    return calls


# ---------------------------------------------------------------------
# Cross-module reference integrity — what `validate` would catch
# ---------------------------------------------------------------------


class TestNoDanglingModuleReferences:
    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_every_module_output_referenced_by_the_root_exists(self, cloud) -> None:
        root = TERRAFORM / cloud
        referenced = set()
        for tf in root.glob("*.tf"):
            referenced.update(
                re.findall(r"module\.([a-z0-9_]+)(?:\[0\])?\.([a-z0-9_]+)", read(tf))
            )

        missing = []
        for module_name, output_name in sorted(referenced):
            module_dir = root / "modules" / module_name
            if not module_dir.is_dir():
                missing.append(f"{cloud}: module '{module_name}' directory does not exist")
                continue
            if output_name not in declared_outputs(module_dir):
                missing.append(
                    f"{cloud}: module.{module_name}.{output_name} is referenced "
                    f"but {module_dir.relative_to(REPO_ROOT)} declares no such output"
                )
        assert not missing, "\n".join(missing)

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_the_environment_root_only_forwards_outputs_that_exist(self, cloud) -> None:
        # The deployable root wraps the reusable module. An output it
        # forwards that the inner module does not declare fails only at
        # apply time, which is the worst moment to find out.
        env_root = TERRAFORM / cloud / "environments" / "test" / "main.tf"
        inner = declared_outputs(TERRAFORM / cloud)
        referenced = set(
            re.findall(
                r"module\.compliance_test_environment\.([a-z0-9_]+)", read(env_root)
            )
        )
        assert referenced <= inner, (
            f"{cloud}: forwarded but not declared on the inner module: "
            f"{sorted(referenced - inner)}"
        )


class TestRequiredVariablesArePassed:
    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_every_module_call_supplies_its_required_variables(self, cloud) -> None:
        root = TERRAFORM / cloud
        problems = []
        for module_name, args in module_calls(root / "main.tf").items():
            module_dir = root / "modules" / module_name
            if not module_dir.is_dir():
                continue
            required = {
                name
                for name, has_default in declared_variables(module_dir).items()
                if not has_default
            }
            missing = required - set(args)
            if missing:
                problems.append(f"{cloud}: module '{module_name}' missing {sorted(missing)}")
        assert not problems, "\n".join(problems)

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_no_module_call_passes_an_undeclared_variable(self, cloud) -> None:
        root = TERRAFORM / cloud
        problems = []
        for module_name, args in module_calls(root / "main.tf").items():
            module_dir = root / "modules" / module_name
            if not module_dir.is_dir():
                continue
            declared = set(declared_variables(module_dir)) | {"source", "count", "providers"}
            unknown = set(args) - declared
            if unknown:
                problems.append(f"{cloud}: module '{module_name}' passes unknown {sorted(unknown)}")
        assert not problems, "\n".join(problems)


# ---------------------------------------------------------------------
# AWS — the fixture must be a fixture, not the account's default VPC
# ---------------------------------------------------------------------


class TestAwsNetworkIsDedicated:
    """The point of STEP 9. Before it, EC2 launched into
    `data.aws_subnets.default.ids[0]`, so every network-topology finding
    described whatever the AWS account happened to contain.
    """

    NETWORK_MODULES = ("network", "compute", "database")

    @pytest.mark.parametrize("module_name", NETWORK_MODULES)
    def test_no_default_vpc_data_source(self, module_name) -> None:
        text = read(AWS / "modules" / module_name / "main.tf")
        # Comments legitimately mention the old dependency to explain
        # why it was removed; strip them before checking for real HCL.
        code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
        assert 'data "aws_vpc" "default"' not in code
        assert 'data "aws_subnets" "default"' not in code
        assert "data.aws_subnets.default" not in code
        assert "data.aws_vpc.default" not in code

    def test_a_non_default_vpc_is_created(self) -> None:
        text = read(AWS / "modules" / "network" / "main.tf")
        assert 'resource "aws_vpc" "test"' in text
        # `default = true` on an aws_vpc data source is the anti-pattern
        # this module exists to replace. Comments stripped first — the
        # module docstring names the old pattern in order to explain
        # why it is gone.
        code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
        assert "default = true" not in code

    def test_every_network_resource_type_the_collectors_read_is_created(self) -> None:
        # STEP 8A shipped five collectors with no Terraform at all.
        text = read(AWS / "modules" / "network" / "main.tf")
        for resource_type in (
            "aws_vpc",
            "aws_subnet",
            "aws_route_table",
            "aws_internet_gateway",
            "aws_network_acl",
            "aws_security_group",
        ):
            assert f'resource "{resource_type}"' in text, f"{resource_type} not created"

    def test_every_subnet_is_explicitly_associated_with_a_route_table(self) -> None:
        # STEP 8A.1 recorded that the main-route-table fallback is NOT
        # modelled by the collectors: an unassociated subnet reads as
        # "no route" rather than "the main route". Explicit associations
        # keep the fixture off that unmodelled path.
        text = read(AWS / "modules" / "network" / "main.tf")
        subnets = set(re.findall(r'resource\s+"aws_subnet"\s+"([a-z0-9_]+)"', text))
        associated = set(
            re.findall(r"subnet_id\s*=\s*aws_subnet\.([a-z0-9_]+)\.id", text)
        )
        assert subnets <= associated, f"unassociated subnets: {sorted(subnets - associated)}"

    def test_the_public_route_table_targets_an_internet_gateway(self) -> None:
        # `route-table-has-internet-route` fires only for a default route
        # whose target id starts with `igw-`; the normalizer explicitly
        # rejects nat-/vgw-/vpce-. Nothing else substitutes.
        text = read(AWS / "modules" / "network" / "main.tf")
        public_rt = text.split('resource "aws_route_table" "public"')[1].split("\nresource ")[0]
        assert 'cidr_block = "0.0.0.0/0"' in public_rt
        assert "gateway_id = aws_internet_gateway.test.id" in public_rt

    def test_the_private_route_table_has_no_internet_route(self) -> None:
        text = read(AWS / "modules" / "network" / "main.tf")
        private_rt = text.split('resource "aws_route_table" "private"')[1].split("\nresource ")[0]
        assert "0.0.0.0/0" not in private_rt
        assert "gateway_id" not in private_rt


class TestAwsFixtureShape:
    def test_the_noncompliant_instance_is_public_and_the_compliant_one_is_not(self) -> None:
        # The two halves of
        # `ec2-instance-in-internet-routed-subnet-with-public-ip`: a
        # public IP AND an internet-routed subnet. Either alone is not a
        # finding, so the pair has to be exact.
        calls = module_calls(AWS / "main.tf")["compute"]
        assert calls["noncompliant_subnet_id"] == "module.network.public_subnet_id"
        assert calls["compliant_subnet_id"] == "module.network.private_subnet_id"

        ec2 = read(AWS / "modules" / "compute" / "main.tf")
        compliant = ec2.split('resource "aws_instance" "compliant"')[1].split("\nresource ")[0]
        noncompliant = ec2.split('resource "aws_instance" "noncompliant"')[1]
        assert "associate_public_ip_address = false" in compliant
        assert "associate_public_ip_address = true" in noncompliant

    def test_ec2_security_groups_come_from_the_same_vpc(self) -> None:
        # A hard AWS constraint, not a preference: a security group
        # belongs to exactly one VPC, and attaching a default-VPC group
        # to an instance in another VPC fails at apply time.
        calls = module_calls(AWS / "main.tf")["compute"]
        for key in ("compliant_security_group_id", "noncompliant_security_group_id"):
            assert calls[key].startswith("module.network."), (
                f"{key} must come from network, got {calls[key]}"
            )

    def test_rds_uses_the_private_subnets_and_is_not_publicly_accessible(self) -> None:
        calls = module_calls(AWS / "main.tf")["database"]
        assert calls["private_subnet_ids"] == "module.network.private_subnet_ids"
        rds = read(AWS / "modules" / "database" / "main.tf")
        assert "publicly_accessible = false" in rds
        assert "storage_encrypted = true" in rds

    def test_rds_backups_are_enabled(self) -> None:
        # `rds-automated-backups-disabled` keys on retention == 0, which
        # is AWS's own encoding for "off". Any value above 0 passes.
        rds = read(AWS / "modules" / "database" / "main.tf")
        retention = re.search(r"backup_retention_period\s*=\s*(\d+)", rds)
        assert retention is not None
        assert int(retention.group(1)) > 0

    def test_the_rds_master_password_is_generated_not_authored(self) -> None:
        rds = read(AWS / "modules" / "database" / "main.tf")
        assert 'resource "random_password" "master"' in rds
        assert "password = random_password.master.result" in rds

    def test_the_random_provider_is_declared(self) -> None:
        # Used by the RDS module; an undeclared provider fails at init.
        assert 'source  = "hashicorp/random"' in read(AWS / "versions.tf")
        assert 'source  = "hashicorp/random"' in read(
            AWS / "environments" / "test" / "main.tf"
        )


class TestAwsCostControl:
    def test_no_nat_gateway_anywhere(self) -> None:
        # The one expensive piece of a normal public/private VPC — an
        # hourly charge plus data processing, and nothing under test
        # needs egress from the private subnet.
        for tf in AWS.rglob("*.tf"):
            assert 'resource "aws_nat_gateway"' not in read(tf), tf

    @pytest.mark.parametrize(
        "resource_type",
        [
            "aws_lb",
            "aws_alb",
            "aws_elb",
            "aws_eks_cluster",
            "aws_ecs_cluster",
            "aws_vpn_gateway",
            "aws_ec2_transit_gateway",
        ],
    )
    def test_no_expensive_resource_types(self, resource_type) -> None:
        for tf in AWS.rglob("*.tf"):
            assert f'resource "{resource_type}"' not in read(tf), f"{resource_type} in {tf}"

    def test_rds_uses_the_cheapest_encryption_capable_class(self) -> None:
        variables = read(AWS / "modules" / "database" / "variables.tf")
        assert 'default     = "db.t4g.micro"' in variables

    def test_rds_is_single_az_without_paid_monitoring(self) -> None:
        rds = read(AWS / "modules" / "database" / "main.tf")
        assert "multi_az = false" in rds
        assert "performance_insights_enabled = false" in rds
        assert "monitoring_interval          = 0" in rds

    def test_rds_can_be_destroyed_without_manual_steps(self) -> None:
        # A fixture that resists `terraform destroy` becomes a monthly
        # bill. Final snapshots and deletion protection both do that.
        rds = read(AWS / "modules" / "database" / "main.tf")
        assert "skip_final_snapshot = true" in rds
        assert "deletion_protection = false" in rds


# ---------------------------------------------------------------------
# Azure — RBAC blast radius
# ---------------------------------------------------------------------


class TestAzureRbacFixture:
    MODULE = AZURE / "modules" / "identity"

    def test_the_compliant_assignment_is_always_created(self) -> None:
        # Reader at resource-group scope: read-only, one resource group.
        # Safe by default, so it is not gated.
        main = read(self.MODULE / "main.tf")
        benign = main.split('resource "azurerm_role_assignment" "benign"')[1]
        assert "count" not in benign.split("}")[0]
        assert "scope              = var.resource_group_id" in benign

    def test_the_privileged_assignment_is_separately_gated(self) -> None:
        # STEP 8C gated both behind one flag, so anyone wanting the
        # harmless fixture had to accept subscription-wide Owner.
        main = read(self.MODULE / "main.tf")
        privileged = main.split('resource "azurerm_role_assignment" "privileged"')[1]
        assert "count = var.enable_privileged_assignment ? 1 : 0" in privileged
        assert "scope              = data.azurerm_subscription.current.id" in privileged

    def test_the_privileged_flag_defaults_to_false(self) -> None:
        for path, name in (
            (self.MODULE / "variables.tf", "enable_privileged_assignment"),
            (AZURE / "variables.tf", "enable_privileged_rbac_fixture"),
            (AZURE / "environments" / "test" / "variables.tf", "enable_privileged_rbac_fixture"),
        ):
            text = read(path)
            block = text.split(f'variable "{name}"')[1].split("\nvariable ")[0]
            assert "default     = false" in block, f"{name} in {path} must default to false"

    def test_enabling_the_privileged_fixture_requires_the_identity_fixture(self) -> None:
        # The privileged assignment attaches to the identity the other
        # flag creates; enabling it alone would fail at apply time with
        # an unhelpful error.
        block = read(AZURE / "variables.tf").split('variable "enable_privileged_rbac_fixture"')[1]
        assert "validation" in block
        assert "var.enable_identity_rbac_fixture" in block

    def test_the_deployable_root_forwards_both_flags(self) -> None:
        # Defect D1: these existed on the inner module but the root you
        # actually apply neither declared nor forwarded them, so the
        # fixture could not be created by the documented procedure.
        env_main = read(AZURE / "environments" / "test" / "main.tf")
        assert "enable_identity_rbac_fixture   = var.enable_identity_rbac_fixture" in env_main
        assert "enable_privileged_rbac_fixture = var.enable_privileged_rbac_fixture" in env_main

    def test_the_deployable_root_exposes_the_fixture_outputs(self) -> None:
        env_outputs = declared_outputs(AZURE / "environments" / "test")
        assert {
            "identity_principal_id",
            "identity_principal_resource_id",
            "identity_role_assignment_id",
            "identity_role_definition_id",
            "identity_assignment_scope",
            "identity_benign_role_assignment_id",
            "identity_benign_scope",
        } <= env_outputs

    def test_role_definitions_are_read_not_created(self) -> None:
        # Built-in role GUIDs are stable, but hardcoding one would mean
        # the fixture asserts an id instead of using Azure's own.
        main = read(self.MODULE / "main.tf")
        assert 'data "azurerm_role_definition" "owner"' in main
        assert 'data "azurerm_role_definition" "reader"' in main
        assert 'resource "azurerm_role_definition"' not in main

    def test_the_principal_is_a_managed_identity(self) -> None:
        # Deterministic, no Entra admin consent, and no credential to
        # store or leak — unlike a user or an app registration.
        assert 'resource "azurerm_user_assigned_identity" "test"' in read(self.MODULE / "main.tf")

    def test_step_8d_resources_are_absent(self) -> None:
        # STEP 9 is explicitly not STEP 8D.
        for resource_type in (
            "azurerm_mssql_server",
            "azurerm_mssql_database",
            "azurerm_private_endpoint",
        ):
            for tf in AZURE.rglob("*.tf"):
                assert f'resource "{resource_type}"' not in read(tf), f"{resource_type} in {tf}"


# ---------------------------------------------------------------------
# Safety guards — must survive every future edit
# ---------------------------------------------------------------------


class TestSafetyGuards:
    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_the_environment_guard_refuses_anything_but_test(self, cloud) -> None:
        block = read(TERRAFORM / cloud / "variables.tf").split('variable "environment"')[1]
        block = block.split("\nvariable ")[0]
        assert 'condition     = var.environment == "test"' in block
        assert "error_message" in block

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_the_environment_variable_has_no_default(self, cloud) -> None:
        # No default means it must be supplied deliberately. A default
        # of "test" would let an unconfigured apply succeed silently.
        block = read(TERRAFORM / cloud / "variables.tf").split('variable "environment"')[1]
        block = block.split("\nvariable ")[0]
        assert not re.search(r"^\s*default\s*=", block, re.MULTILINE)

    def test_aws_tags_every_resource_through_provider_default_tags(self) -> None:
        providers = read(AWS / "providers.tf")
        assert "default_tags" in providers
        for tag in ("Environment", "ManagedBy", "Purpose"):
            assert tag in providers

    def test_the_test_only_purpose_is_declared(self) -> None:
        # Whitespace-insensitive: `terraform fmt` realigns the `=` in
        # this block whenever a neighbouring key changes length, so
        # pinning the spacing would make the test fail on formatting
        # rather than on the thing it cares about.
        assert re.search(
            r'Purpose\s*=\s*"complianceiq-test"', read(AWS / "providers.tf")
        ), "provider default_tags must carry Purpose = complianceiq-test"

    def test_no_state_file_is_committed(self) -> None:
        assert not list(TERRAFORM.rglob("*.tfstate")), "a Terraform state file is present"
        assert not list(TERRAFORM.rglob("*.tfstate.backup"))

    def test_no_literal_credential_is_committed(self) -> None:
        # The RDS password is generated; nothing else should carry one.
        for tf in TERRAFORM.rglob("*.tf"):
            text = read(tf)
            for line in text.splitlines():
                stripped = line.strip()
                if stripped.startswith("#") or "description" in stripped:
                    continue
                match = re.match(r"(password|secret|client_secret)\s*=\s*\"([^\"]+)\"", stripped)
                assert match is None, f"literal credential in {tf}: {stripped}"


# ---------------------------------------------------------------------
# Module architecture — capability boundaries, not resource boundaries
# ---------------------------------------------------------------------


class TestModuleArchitecture:
    """The shape of the tree, pinned so it cannot drift back.

    The defect this guards against actually happened: `network` and
    `vpc` both existed, both claimed the network capability, and the
    one named `network` held only security groups in the account's
    default VPC. Nothing about the name signalled that it had stopped
    being the network, and no test noticed.
    """

    #: Every module must map to a capability ComplianceIQ actually
    #: collects. A module with no collector behind it is orphan
    #: infrastructure.
    AWS_MODULES = {
        "network",     # Vpc/Subnet/RouteTable/InternetGateway/NetworkAcl/SecurityGroup collectors
        "compute",     # Ec2Collector
        "database",    # RdsInstanceCollector
        "identity",    # IamCollector, IamAccountCollector
        "storage",     # S3Collector
        "encryption",  # KmsCollector
        "audit",       # CloudTrailCollector
    }

    AZURE_MODULES = {
        "identity",    # RoleAssignmentCollector, RoleDefinitionCollector
        "network",     # NetworkSecurityGroupCollector
        "compute",     # VirtualMachineCollector
        "storage",     # StorageAccountCollector
        "key_vault",   # KeyVaultCollector
        "monitor",     # ActivityLogSettingCollector
    }

    @pytest.mark.parametrize(
        "cloud, expected",
        [("aws", AWS_MODULES), ("azure", AZURE_MODULES)],
    )
    def test_the_module_set_is_exactly_the_supported_capabilities(
        self, cloud, expected
    ) -> None:
        present = {
            d.name for d in (TERRAFORM / cloud / "modules").iterdir() if d.is_dir()
        }
        assert present == expected

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_no_module_is_named_after_a_resource_rather_than_a_capability(
        self, cloud
    ) -> None:
        # `s3_test_resource`, `ec2_test_resource`, `vpc_test_resource`…
        # named the service, not the thing under test. That is what let
        # two modules both claim "network".
        for module_dir in (TERRAFORM / cloud / "modules").iterdir():
            assert not module_dir.name.endswith("_test_resource"), module_dir.name

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_every_module_has_the_four_required_files(self, cloud) -> None:
        missing = []
        for module_dir in sorted((TERRAFORM / cloud / "modules").iterdir()):
            if not module_dir.is_dir():
                continue
            for filename in ("main.tf", "variables.tf", "outputs.tf", "README.md"):
                if not (module_dir / filename).is_file():
                    missing.append(f"{cloud}/{module_dir.name}/{filename}")
        assert not missing, f"missing module files: {missing}"

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_every_module_is_actually_composed_by_the_root(self, cloud) -> None:
        # A module nobody calls is dead Terraform — the infrastructure
        # equivalent of an unregistered collector.
        called = set(module_calls(TERRAFORM / cloud / "main.tf"))
        present = {
            d.name for d in (TERRAFORM / cloud / "modules").iterdir() if d.is_dir()
        }
        assert present == called, f"{cloud}: not composed: {sorted(present - called)}"

    @pytest.mark.parametrize("cloud", ["aws", "azure"])
    def test_the_composition_root_declares_no_infrastructure_of_its_own(
        self, cloud
    ) -> None:
        # The environment root composes; it does not implement. Azure's
        # resource group and random suffix are the deliberate exception:
        # the RG is the container every module is placed into, so it
        # cannot live inside any one of them.
        text = read(TERRAFORM / cloud / "main.tf")
        declared = set(re.findall(r'^resource\s+"([a-z0-9_]+)"', text, re.MULTILINE))
        allowed = (
            {"azurerm_resource_group", "random_string"} if cloud == "azure" else set()
        )
        assert declared <= allowed, f"{cloud} root declares {sorted(declared - allowed)}"

    def test_the_aws_network_module_owns_every_security_group(self) -> None:
        # The merge that fixed the defect. Security groups belong to
        # exactly one VPC, so they cannot live anywhere but with the VPC.
        network = read(AWS / "modules" / "network" / "main.tf")
        assert network.count('resource "aws_security_group"') == 4
        for other in ("compute", "database", "identity", "storage", "encryption", "audit"):
            other_text = read(AWS / "modules" / other / "main.tf")
            assert 'resource "aws_security_group"' not in other_text, other

    def test_the_chained_exposure_group_survived_the_merge(self) -> None:
        # It is the only source of the security_group --ALLOWS-->
        # security_group edge. Losing it in the merge would have removed
        # a relationship nothing else produces.
        network = read(AWS / "modules" / "network" / "main.tf")
        assert 'resource "aws_security_group" "chained_to_open"' in network
        assert "security_groups = [aws_security_group.noncompliant.id]" in network
        assert "chained_to_open_security_group_id" in declared_outputs(
            AWS / "modules" / "network"
        )

    def test_azure_modules_keep_azure_native_names(self) -> None:
        # `key_vault`, not `encryption`. Key Vault is a distinct Azure
        # service covering secrets, keys and certificates; forcing the
        # AWS KMS vocabulary onto it would misrepresent both.
        present = {d.name for d in (AZURE / "modules").iterdir() if d.is_dir()}
        assert "key_vault" in present
        assert "encryption" not in present
        assert "database" not in present  # no Azure SQL collector exists

    def test_no_terraform_exists_for_unsupported_azure_capabilities(self) -> None:
        # Private Endpoint and Azure SQL have no collector, no
        # normalizer and no rule. Terraform for them would be
        # infrastructure ComplianceIQ cannot see — orphan by definition.
        for resource_type in (
            "azurerm_private_endpoint",
            "azurerm_mssql_server",
            "azurerm_mssql_database",
        ):
            for tf in AZURE.rglob("*.tf"):
                assert f'resource "{resource_type}"' not in read(tf), f"{resource_type} in {tf}"

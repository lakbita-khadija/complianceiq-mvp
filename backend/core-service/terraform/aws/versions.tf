terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    # STEP 9: generates the RDS master password. No password is
    # authored in this repository and there is no default to forget to
    # change.
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

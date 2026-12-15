"""Private first-time setup of the Pune Trails test webhook in AWS CloudShell."""
from datetime import datetime, timezone
from getpass import getpass, GetPassWarning
from http.client import HTTPSConnection, HTTPException
import json
import re
import secrets
import subprocess
import sys
import time
import warnings

import boto3
from botocore.exceptions import ClientError

REGION = "ap-south-1"
STACK = "pune-trails-demo"
NAME = f"/{STACK}/config"


def check_plan():
    try:
        plan = json.loads(subprocess.check_output([
            "aws", "freetier", "get-account-plan-state", "--region", "us-east-1",
            "--output", "json", "--no-cli-pager"
        ], stderr=subprocess.DEVNULL))
        balance = plan["accountPlanRemainingCredits"]
        expiry = datetime.fromisoformat(plan["accountPlanExpirationDate"].replace("Z", "+00:00"))
        if (plan["accountPlanType"] == "FREE" and plan["accountPlanStatus"] == "ACTIVE"
                and balance["unit"] == "USD" and float(balance["amount"]) > 0
                and expiry > datetime.now(timezone.utc)):
            return
    except (OSError, subprocess.CalledProcessError, KeyError, TypeError, ValueError):
        pass
    sys.exit("Stopped. Could not confirm an active AWS Free plan with credits and time left.")


def callback_host():
    cf = boto3.client("cloudformation", region_name=REGION)
    stack = cf.describe_stacks(StackName=STACK)["Stacks"][0]
    outputs = {item["OutputKey"]: item["OutputValue"] for item in stack["Outputs"]}
    match = re.fullmatch(r"https://([a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com)/whatsapp",
                         outputs.get("MetaTestCallback", ""))
    if not match or outputs.get("ConfigParameter") != NAME:
        sys.exit("Stopped. The stack outputs do not match the Pune Trails test callback.")
    return match.group(1)


def field(label, pattern):
    while True:
        value = getpass(label + " (hidden): ").strip()
        if re.fullmatch(pattern, value):
            return value
        print("Check the format and try again.")


def new_config():
    print("Paste one value at a time. Press Enter after each. Input stays hidden.")
    values = {
        "WA_TEST_MODE": "yes",
        "WA_PHONE_NUMBER_ID": field("Meta test Phone Number ID, digits only", r"[0-9]{5,30}"),
        "WA_TEST_SENDER": field("Your verified To number, e.g. 91 then ten digits", r"[1-9][0-9]{6,14}"),
        "WA_GRAPH_VERSION": field("Graph version from Meta, e.g. v25.0", r"v[0-9]{1,2}\.[0-9]"),
        "WA_APP_SECRET": field("Meta App Secret from App settings > Basic", r"\S{16,}"),
        "WA_ACCESS_TOKEN": field("Temporary WhatsApp access token, omit Bearer", r"\S{20,}"),
        "WA_VERIFY_TOKEN": secrets.token_hex(24),
    }
    if values["WA_APP_SECRET"] == values["WA_ACCESS_TOKEN"]:
        sys.exit("Stopped. The App Secret and access token must be different.")
    return {"publicAI": False, "whatsappTest": values}


def configure(ssm):
    try:
        current = ssm.get_parameter(Name=NAME, WithDecryption=True)["Parameter"]
    except ssm.exceptions.ParameterNotFound:
        config = new_config()
        encoded = json.dumps(config)
        if len(encoded.encode()) > 4096:
            sys.exit("Stopped. Check the pasted fields. Standard parameter size exceeded.")
        check_plan()
        ssm.put_parameter(Name=NAME, Type="SecureString", Tier="Standard",
                          Value=encoded, Overwrite=False)
        print("Saved encrypted test settings in", NAME)
        return config["whatsappTest"]["WA_VERIFY_TOKEN"]

    print("Existing settings left unchanged. Rechecking the saved callback.")
    if current["Type"] == "SecureString":
        config = json.loads(current["Value"])
        test = config.get("whatsappTest", {})
        token = test.get("WA_VERIFY_TOKEN", "")
        if test.get("WA_TEST_MODE") == "yes" and re.fullmatch(r"[A-Za-z0-9_-]{20,128}", token):
            return token
    sys.exit("This parameter already exists. Follow the manual merge steps in docs/NO-COST.md.")


def probe(host, token):
    # No redirects, no phone messages. Check the same GET challenge Meta uses.
    challenge = str(secrets.randbelow(10**12))
    url = f"/whatsapp?hub.mode=subscribe&hub.challenge={challenge}&hub.verify_token={token}"
    connection = HTTPSConnection(host, timeout=10)
    try:
        connection.request("GET", url)
        response = connection.getresponse()
        return response.status == 200 and response.read(32) == challenge.encode()
    except (OSError, HTTPException):
        return False
    finally:
        connection.close()


def main():
    if not all(stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)):
        sys.exit("Open an interactive AWS CloudShell terminal without redirection.")
    warnings.simplefilter("error", GetPassWarning)
    check_plan()
    host = callback_host()
    print("Pune Trails in Mumbai. Checking", NAME)
    token = configure(boto3.client("ssm", region_name=REGION))
    if not probe(host, token):
        print("Waiting 65 seconds for Lambda to refresh its settings...")
        time.sleep(65)
        if not probe(host, token):
            sys.exit("Callback check failed. Check Lambda settings and rerun to retry.")
    print("AWS callback check passed. Keep the next screen private.")
    input("Open Meta > Configure Webhooks, then press Enter to show the fields here.")
    # Use the terminal's alternate screen to keep the token out of ordinary scrollback.
    try:
        print("\033[?1049h\033[2J\033[HCopy these fields into Meta. Do not share this screen.")
        print(f"Callback URL: https://{host}/whatsapp")
        print("Verify token:", token)
        input("Choose Verify and save in Meta. Press Enter here to hide the fields.")
    finally:
        print("\033[2J\033[H\033[?1049l", end="", flush=True)
    print("After Meta verifies the URL, subscribe to messages and use the dashboard test.")
    print("A callback check alone does not confirm live WhatsApp replies.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Stopped.")
    except ClientError as exc:
        sys.exit("AWS error: " + exc.response["Error"]["Code"] + ". Check the stack and permissions.")
    except Exception as exc:
        sys.exit("Setup stopped (" + type(exc).__name__ + "). Check CloudShell and the saved settings.")

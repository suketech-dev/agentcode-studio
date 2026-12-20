import base64
import binascii
import secrets

PUBLIC_PATHS = frozenset({"/health"})


def is_request_authorized(
    auth_header: str | None,
    expected_token: str,
    expected_username: str = "admin",
) -> bool:
    if not expected_token:
        return True
    if not auth_header:
        return False

    scheme, sep, credentials = auth_header.strip().partition(" ")
    if not sep or not credentials:
        return False

    scheme_lower = scheme.lower()
    if scheme_lower == "bearer":
        return secrets.compare_digest(
            credentials.strip().encode("utf-8"),
            expected_token.encode("utf-8"),
        )

    if scheme_lower == "basic":
        try:
            decoded = base64.b64decode(credentials.strip(), validate=True).decode("utf-8")
        except (binascii.Error, ValueError, UnicodeDecodeError):
            return False
        username, colon, password = decoded.partition(":")
        if not colon:
            return False
        user_ok = secrets.compare_digest(
            username.encode("utf-8"),
            expected_username.encode("utf-8"),
        )
        pass_ok = secrets.compare_digest(
            password.encode("utf-8"),
            expected_token.encode("utf-8"),
        )
        return user_ok and pass_ok

    return False

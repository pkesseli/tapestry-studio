/**
 * Self-signed certificates for HTTPS tests only (made with openssl, EC P-256, valid for 100 years). The keys are public
 * by being here: never use them for a real server; the model server makes its own on first start.
 */

/** Private key of the test server. */
export const TEST_SERVER_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgnEOuQCCVnFW7q5p4
o4L9wpisikk8H1rIQeAA6WBNGEahRANCAATY6Htx0/KMygV0VvyVq+ZqmqGXQ5YN
l57kjP7xdk21bXyPEwXbFPAxkW3epIeT0vRsJRzD4Fd+u0GWKdMf7Dat
-----END PRIVATE KEY-----
`;

/** Certificate of the test server. */
export const TEST_SERVER_CERT = `-----BEGIN CERTIFICATE-----
MIIBajCCARCgAwIBAgIUH9O1gYdZXzvAPQ3pdEnGOacs5BIwCgYIKoZIzj0EAwIw
GjEYMBYGA1UEAwwPVGFwZXN0cnkgdGVzdCBhMCAXDTI2MTIwNjE2Mjg0MVoYDzIx
MjYxMTEyMTYyODQxWjAaMRgwFgYDVQQDDA9UYXBlc3RyeSB0ZXN0IGEwWTATBgcq
hkjOPQIBBggqhkjOPQMBBwNCAATY6Htx0/KMygV0VvyVq+ZqmqGXQ5YNl57kjP7x
dk21bXyPEwXbFPAxkW3epIeT0vRsJRzD4Fd+u0GWKdMf7DatozIwMDAdBgNVHQ4E
FgQUPYX2T+66J9GCLwQWceEMw/UZ71kwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjO
PQQDAgNIADBFAiBc81x11sAifabqtxTq1KjFpJSpK2CSF89TmQvEx4aEAQIhANyv
VsztlVs03UfWH222UI3MazsnlsNnm6tifIIzwcpc
-----END CERTIFICATE-----
`;

/** Private key of a different server, to prove that only the pinned certificate is trusted. */
export const OTHER_SERVER_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgOLbrtf8qwhUZhyRb
/vHlVkIzH3wDuvXQ+BFsCw+WLi6hRANCAASw7se4XlR+Nv+rTOATZ+NHBNpzyfA8
nnINnuG0tbIcuMZ9yd1tvg8HGa7kIyTTltxF8ZtGggzeMrPz5g328yRB
-----END PRIVATE KEY-----
`;

/** Certificate of that different server. */
export const OTHER_SERVER_CERT = `-----BEGIN CERTIFICATE-----
MIIBajCCARCgAwIBAgIUXLNMKX02ZwnSe3R+59PlmQgjxe0wCgYIKoZIzj0EAwIw
GjEYMBYGA1UEAwwPVGFwZXN0cnkgdGVzdCBiMCAXDTI2MTIwNjE2Mjg0MVoYDzIx
MjYxMTEyMTYyODQxWjAaMRgwFgYDVQQDDA9UYXBlc3RyeSB0ZXN0IGIwWTATBgcq
hkjOPQIBBggqhkjOPQMBBwNCAASw7se4XlR+Nv+rTOATZ+NHBNpzyfA8nnINnuG0
tbIcuMZ9yd1tvg8HGa7kIyTTltxF8ZtGggzeMrPz5g328yRBozIwMDAdBgNVHQ4E
FgQUaIA36kPRPvo7Geda7BSd1xuRc6gwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjO
PQQDAgNIADBFAiBgZAoOga4KqSyI8nLNmQOJisJvCVqKRDy+XWjiuPPlpgIhAMAm
Yp1dKWCriAo/0kgZo0hH2qMMtzIOG/w0D9aGH6X2
-----END CERTIFICATE-----
`;

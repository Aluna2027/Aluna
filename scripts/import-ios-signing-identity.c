#include <CoreFoundation/CoreFoundation.h>
#include <Security/Security.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void require_success(OSStatus status, const char *operation)
{
    if (status != errSecSuccess) {
        fprintf(stderr, "%s failed (macOS status %d).\n", operation, (int)status);
        exit(EXIT_FAILURE);
    }
}

int main(int argc, char **argv)
{
    if (argc != 3) {
        fputs("Usage: import-ios-signing-identity <pkcs12-path> <temporary-keychain>\n", stderr);
        return EXIT_FAILURE;
    }
    const char *password_bytes = getenv("APPLE_DISTRIBUTION_P12_PASSWORD");
    if (password_bytes == NULL || *password_bytes == '\0') {
        fputs("The Apple Distribution PKCS#12 password secret is missing.\n", stderr);
        return EXIT_FAILURE;
    }
    CFStringRef password = CFStringCreateWithCString(NULL, password_bytes, kCFStringEncodingUTF8);
    if (password == NULL) {
        fputs("The Apple Distribution PKCS#12 password must be valid UTF-8.\n", stderr);
        return EXIT_FAILURE;
    }

    CFURLRef url = CFURLCreateFromFileSystemRepresentation(
        NULL, (const UInt8 *)argv[1], strlen(argv[1]), false);
    CFDataRef bundle = NULL;
    if (url == NULL ||
        !CFURLCreateDataAndPropertiesFromResource(NULL, url, &bundle, NULL, NULL, NULL) ||
        bundle == NULL || CFDataGetLength(bundle) == 0) {
        fputs("The decoded Apple Distribution PKCS#12 bundle could not be read.\n", stderr);
        return EXIT_FAILURE;
    }

    SecKeychainRef keychain = NULL;
    require_success(SecKeychainOpen(argv[2], &keychain), "Opening the temporary signing keychain");
    SecTrustedApplicationRef codesign = NULL;
    require_success(SecTrustedApplicationCreateFromPath("/usr/bin/codesign", &codesign),
                    "Identifying the trusted codesign tool");
    const void *trusted_tools[] = {codesign};
    CFArrayRef trusted = CFArrayCreate(NULL, trusted_tools, 1, &kCFTypeArrayCallBacks);
    SecAccessRef access = NULL;
    require_success(SecAccessCreate(CFSTR("Aluna TestFlight Distribution"), trusted, &access),
                    "Configuring distribution key access");

    // SecPKCS12Import supports PBES2/AES and SHA-256 and accepts a file-backed destination.
    const void *keys[] = {
        kSecImportExportPassphrase, kSecImportExportKeychain, kSecImportExportAccess,
    };
    const void *values[] = {password, keychain, access};
    CFDictionaryRef options = CFDictionaryCreate(
        NULL, keys, values, 3, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CFArrayRef imported = NULL;
    OSStatus status = SecPKCS12Import(bundle, options, &imported);
    if (status == errSecAuthFailed) {
        fputs("The PKCS#12 authentication check failed. Verify the bundle and its password secrets together.\n", stderr);
    } else if (status == errSecDecode) {
        fputs("macOS could not decode the PKCS#12 bundle. Verify the Base64 secret contains the original .p12 bytes.\n", stderr);
    }
    require_success(status, "Importing the Apple Distribution PKCS#12");

    size_t identities = 0;
    for (CFIndex index = 0; imported != NULL && index < CFArrayGetCount(imported); index++) {
        CFDictionaryRef item = CFArrayGetValueAtIndex(imported, index);
        if (CFDictionaryContainsKey(item, kSecImportItemIdentity)) {
            identities++;
        }
    }
    if (identities != 1) {
        fputs("The PKCS#12 bundle must contain exactly one certificate and private-key identity.\n", stderr);
        return EXIT_FAILURE;
    }

    CFRelease(imported);
    CFRelease(options);
    CFRelease(access);
    CFRelease(trusted);
    CFRelease(codesign);
    CFRelease(keychain);
    CFRelease(bundle);
    CFRelease(url);
    CFRelease(password);
    puts("Imported one distribution identity into the temporary signing keychain.");
    return EXIT_SUCCESS;
}

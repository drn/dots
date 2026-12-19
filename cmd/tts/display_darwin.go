package main

/*
#cgo LDFLAGS: -framework CoreGraphics
#include <CoreGraphics/CoreGraphics.h>

#define MAX_DISPLAYS 16

static int allDisplaysAsleep() {
    CGDirectDisplayID displays[MAX_DISPLAYS];
    uint32_t count = 0;
    if (CGGetActiveDisplayList(MAX_DISPLAYS, displays, &count) != kCGErrorSuccess) {
        return 0;
    }
    // Asleep displays drop out of the active list, so an empty list falls back to the main display.
    if (count == 0) {
        return CGDisplayIsAsleep(CGMainDisplayID()) ? 1 : 0;
    }
    for (uint32_t i = 0; i < count; i++) {
        if (!CGDisplayIsAsleep(displays[i])) {
            return 0;
        }
    }
    return 1;
}

// The locked key is private but long-standing; no session (ssh, launchd) reads as unlocked.
static int sessionAway() {
    CFDictionaryRef session = CGSessionCopyCurrentDictionary();
    if (!session) {
        return 0;
    }
    int away = 0;
    CFTypeRef locked = CFDictionaryGetValue(session, CFSTR("CGSSessionScreenIsLocked"));
    if (locked && CFGetTypeID(locked) == CFBooleanGetTypeID() && CFBooleanGetValue(locked)) {
        away = 1;
    }
    // A fast-user-switched session is not on the console.
    CFTypeRef onConsole = CFDictionaryGetValue(session, kCGSessionOnConsoleKey);
    if (onConsole && CFGetTypeID(onConsole) == CFBooleanGetTypeID() && !CFBooleanGetValue(onConsole)) {
        away = 1;
    }
    CFRelease(session);
    return away;
}
*/
import "C"

func displayAsleepNative() bool { return C.allDisplaysAsleep() != 0 }

func screenLockedNative() bool { return C.sessionAway() != 0 }

package main

/*
#cgo LDFLAGS: -framework CoreGraphics -framework CoreFoundation
#include <CoreGraphics/CoreGraphics.h>

static int allDisplaysAsleep() {
    CGDirectDisplayID displays[16];
    uint32_t count = 0;
    if (CGGetActiveDisplayList(16, displays, &count) != kCGErrorSuccess) {
        return 0;
    }
    // Asleep displays drop out of the active list; fall back to the main display.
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

static int screenLocked() {
    CFDictionaryRef session = CGSessionCopyCurrentDictionary();
    if (!session) {
        return 0;
    }
    int locked = CFDictionaryContainsKey(session, CFSTR("CGSSessionScreenIsLocked")) ? 1 : 0;
    CFRelease(session);
    return locked;
}
*/
import "C"

// displayAsleep reports whether every display is asleep, i.e. the user is away.
var displayAsleep = func() bool {
	return C.allDisplaysAsleep() != 0
}

// screenLocked reports whether the login session is locked.
var screenLocked = func() bool {
	return C.screenLocked() != 0
}

// skipSpeech reports whether playback should be suppressed.
func skipSpeech() bool {
	return displayAsleep() || screenLocked() || micActive()
}

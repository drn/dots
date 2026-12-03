package main

/*
#cgo LDFLAGS: -framework CoreAudio
#include <CoreAudio/CoreAudio.h>

static const AudioObjectPropertyAddress processList = {
    kAudioHardwarePropertyProcessObjectList,
    kAudioObjectPropertyScopeGlobal,
    kAudioObjectPropertyElementMain
};

static OSStatus processListSize(UInt32 *size) {
    return AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, &processList, 0, NULL, size);
}

static OSStatus readProcessList(UInt32 *size, AudioObjectID *processes) {
    return AudioObjectGetPropertyData(kAudioObjectSystemObject, &processList, 0, NULL, size, processes);
}

static int readProcessInput(AudioObjectID process, UInt32 *running) {
    const AudioObjectPropertyAddress addr = {
        kAudioProcessPropertyIsRunningInput,
        kAudioObjectPropertyScopeGlobal,
        kAudioObjectPropertyElementMain
    };
    UInt32 size = sizeof(*running);
    return AudioObjectGetPropertyData(process, &addr, 0, NULL, &size, running) == 0
        && size == sizeof(*running);
}

static int isDefaultInputRunning() {
    AudioObjectID defaultDevice;
    UInt32 size = sizeof(AudioObjectID);
    AudioObjectPropertyAddress addr = {
        kAudioHardwarePropertyDefaultInputDevice,
        kAudioObjectPropertyScopeGlobal,
        kAudioObjectPropertyElementMain
    };

    OSStatus err = AudioObjectGetPropertyData(
        kAudioObjectSystemObject, &addr, 0, NULL, &size, &defaultDevice
    );
    if (err != 0 || defaultDevice == kAudioObjectUnknown) {
        return 0;
    }

    UInt32 isRunning = 0;
    addr.mSelector = kAudioDevicePropertyDeviceIsRunningSomewhere;
    size = sizeof(UInt32);
    err = AudioObjectGetPropertyData(defaultDevice, &addr, 0, NULL, &size, &isRunning);
    if (err != 0) {
        return 0;
    }

    return isRunning > 0 ? 1 : 0;
}
*/
import "C"

type audioProcessID = C.AudioObjectID

// coreAudioProcesses returns the current clients and whether the query succeeded.
func coreAudioProcesses() ([]audioProcessID, bool) {
	const idSize = C.sizeof_AudioObjectID
	var size C.UInt32
	if C.processListSize(&size) != 0 || size%idSize != 0 {
		return nil, false
	}
	if size == 0 {
		return nil, true
	}

	processes := make([]audioProcessID, size/idSize)
	if C.readProcessList(&size, &processes[0]) != 0 || size%idSize != 0 || int(size/idSize) > len(processes) {
		return nil, false
	}
	return processes[:size/idSize], true
}

func coreAudioProcessInput(process audioProcessID) (running, known bool) {
	var value C.UInt32
	known = C.readProcessInput(process, &value) != 0
	return value != 0, known
}

func anyInputActive(
	list func() ([]audioProcessID, bool),
	input func(audioProcessID) (running, known bool),
	fallback func() bool,
) bool {
	processes, complete := list()
	if !complete {
		return fallback()
	}
	for _, process := range processes {
		running, known := input(process)
		if known && running {
			return true
		}
		// A client can exit between listing it and reading its properties.
		// Keep checking other clients before resorting to the fallback.
		complete = complete && known
	}
	return !complete && fallback()
}

// micActive checks capture across all inputs, including non-default devices.
var micActive = func() bool {
	return anyInputActive(coreAudioProcesses, coreAudioProcessInput, func() bool {
		return C.isDefaultInputRunning() != 0
	})
}

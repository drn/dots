package main

import "testing"

func TestAnyInputActive(t *testing.T) {
	type activity struct{ running, known bool }
	idle := activity{false, true}
	capturing := activity{true, true}
	unknown := activity{false, false}

	tests := []struct {
		name         string
		listOK       bool
		inputs       []activity
		fallback     bool
		wantFallback bool
		want         bool
	}{
		{name: "capture on a later client", listOK: true, inputs: []activity{idle, capturing}, want: true},
		{name: "output only or idle", listOK: true, inputs: []activity{idle, idle}, fallback: true},
		{name: "no clients", listOK: true, fallback: true},
		{name: "list unavailable", wantFallback: true, fallback: true, want: true},
		{name: "client disappeared", listOK: true, inputs: []activity{idle, unknown}, wantFallback: true},
		{name: "capture despite disappearing client", listOK: true, inputs: []activity{unknown, capturing}, want: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			fallbackCalled := false
			got := anyInputActive(func() ([]audioProcessID, bool) {
				ids := make([]audioProcessID, len(tt.inputs))
				for i := range ids {
					ids[i] = audioProcessID(i + 1)
				}
				return ids, tt.listOK
			}, func(id audioProcessID) (bool, bool) {
				state := tt.inputs[int(id)-1]
				return state.running, state.known
			}, func() bool {
				fallbackCalled = true
				return tt.fallback
			})
			if got != tt.want || fallbackCalled != tt.wantFallback {
				t.Errorf("active = %v, fallback called = %v; want %v, %v", got, fallbackCalled, tt.want, tt.wantFallback)
			}
		})
	}
}

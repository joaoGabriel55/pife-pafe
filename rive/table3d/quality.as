// Do guia de desempenho do Rive (docs/gpu-performance.md, "Adapt quality to the device").
// Picks a quality level from the frame rate. Level 0 is full quality. What a
// level means is up to the caller. Tune these on the slowest device you support.
const kSlowFps: f64 = 45;  // a window under this steps down
const kFastFps: f64 = 56;  // a window at or over this counts as fast
const kMaxGap: f64 = 0.25; // one or two longer frames are a pause, not slow frames
const kGain: f64 = 1.12;   // a step down has to speed the game up this much
const kUpAfter: i32 = 4;   // fast windows in a row before a step up
const kTrySteps: i32 = 2;  // steps down to try before giving up
const kScript: f64 = 0.5;  // share of a window in the script that rules a step down out

export class Quality {
    level: i32 = 0;
    private levels: i32;
    private frames: i32 = 0;
    private time: f64 = 0;
    private script: f64 = 0;     // script time in this window
    private hold: i32 = 2;       // windows to skip: start-up, and after a change
    private fast: i32 = 0;       // fast windows in a row
    private need: i32 = kUpAfter;       // fast windows a step up takes
    private sinceUp: i32 = 100;  // windows since the last step up
    private before: f64 = 0;     // rate before the steps down that are on trial
    private tried: i32 = 0;      // steps down on trial
    private gaps: i32 = 0;       // long frames in a row
    private stuck: f64 = 0;      // rate that stepping down did not improve

    constructor(levels: i32) {
        this.levels = levels;
    }

    // Call when the caller recreates its targets for another reason, such as
    // a resize, so the frames that takes are not counted as slow ones.
    restart(): void {
        this.frames = 0;
        this.time = 0;
        this.script = 0;
        if (this.hold < 1) {
            this.hold = 1;
        }
    }

    // Call once a frame from advance, with its seconds and the time the
    // script itself took in the last frame. True when `level` changed, for
    // the caller to apply.
    tick(seconds: f64, scriptSeconds: f64): bool {
        if (seconds <= 0) {
            return false;
        }
        if (seconds <= kMaxGap) {
            this.gaps = 0;
        } else if (++this.gaps < 3) {
            return false; // a pause, or the tab coming back
        }
        this.frames++;
        this.time += seconds;
        this.script += scriptSeconds;
        if (this.time < 1) {
            return false;
        }
        let fps = <f64>this.frames / this.time;
        // A window that is mostly script time is not helped by a lower level.
        let busy = this.script >= this.time * kScript;
        this.frames = 0;
        this.time = 0;
        this.script = 0;
        this.sinceUp++;
        if (this.hold > 0) {
            this.hold--;
            return false;
        }
        if (fps >= kFastFps) {
            this.stuck = 0;
        }
        if (this.tried > 0) {
            if (fps < this.before * kGain) {
                this.hold = 1;
                if (this.tried < kTrySteps && this.level < this.levels - 1) {
                    // No gain yet. One step can be too small to reach the
                    // next refresh of the screen, so try another.
                    this.level++;
                    this.tried++;
                    return true;
                }
                // The steps down bought nothing, so take them back.
                this.level -= this.tried;
                this.tried = 0;
                this.stuck = fps;
                return true;
            }
            this.tried = 0;
        }
        if (fps < kSlowFps && !busy && this.level < this.levels - 1
            && !(this.stuck > 0 && fps > this.stuck * 0.85)) {
            this.level++;
            this.before = fps;
            this.tried = 1;
            this.fast = 0;
            this.hold = 1;
            if (this.sinceUp <= 3) {
                this.need = this.need >= 32 ? 64 : this.need * 2; // the step up did not hold
            }
            return true;
        }
        this.fast = fps >= kFastFps ? this.fast + 1 : 0;
        if (this.fast >= this.need && this.level > 0) {
            this.level--;
            this.fast = 0;
            this.hold = 2;
            this.sinceUp = 0;
            return true;
        }
        return false;
    }
}

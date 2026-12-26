#import <AppKit/AppKit.h>

// Optional, non-public CoreGraphics interfaces. Resolve by name so missing
// classes on a future OS cannot prevent normal SkiDesk capture.
@protocol SkiDeskDisplaySPI
- (instancetype)initWithDescriptor:(id)descriptor;
- (instancetype)initWithWidth:(unsigned)width height:(unsigned)height refreshRate:(double)rate;
- (BOOL)applySettings:(id)settings;
- (unsigned)displayID;
@end

void *SkiDeskCreateDisplay(unsigned width, unsigned height, unsigned *identifier) {
    @try {
        id descriptor = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
        id settings = [NSClassFromString(@"CGVirtualDisplaySettings") new];
        Class screen = NSClassFromString(@"CGVirtualDisplay");
        Class mode = NSClassFromString(@"CGVirtualDisplayMode");
        if (!descriptor || !settings || !screen || !mode) return NULL;
        [descriptor setValue:@"SkiDesk Duo" forKey:@"name"];
        [descriptor setValue:dispatch_get_main_queue() forKey:@"queue"];
        [descriptor setValue:@(width * 2) forKey:@"maxPixelsWide"];
        [descriptor setValue:@(height * 2) forKey:@"maxPixelsHigh"];
        [descriptor setValue:[NSValue valueWithSize:NSMakeSize(width * 0.20, height * 0.20)] forKey:@"sizeInMillimeters"];
        [descriptor setValue:@0xC3 forKey:@"vendorID"];
        [descriptor setValue:@1 forKey:@"productID"];
        [descriptor setValue:@(arc4random_uniform(0xffff) + 1) forKey:@"serialNum"];
        id<SkiDeskDisplaySPI> display = [(id<SkiDeskDisplaySPI>)[screen alloc] initWithDescriptor:descriptor];
        id resolution = [(id<SkiDeskDisplaySPI>)[mode alloc] initWithWidth:width height:height refreshRate:60.0];
        if (!display || !resolution) return NULL;
        [settings setValue:@1 forKey:@"hiDPI"];
        [settings setValue:@[resolution] forKey:@"modes"];
        if (![display applySettings:settings] || ![display displayID]) return NULL;
        *identifier = [display displayID];
        return (__bridge_retained void *)display;
    } @catch (NSException *exception) {
        return NULL;
    }
}

void SkiDeskReleaseDisplay(void *display) {
    if (display) CFRelease(display);
}

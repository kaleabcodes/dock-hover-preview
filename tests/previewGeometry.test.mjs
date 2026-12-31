import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inTravelCorridor, thumbnailGeometry} from '../previewGeometry.js';

const icon = {x: 400, y: 700, width: 48, height: 48};
const popup = {x: 150, y: 400, width: 700, height: 260};

test('diagonal travel stays protected without covering adjacent dock icons', () => {
    assert.ok(inTravelCorridor({x: 424, y: 695}, icon, popup, 'bottom'));
    assert.ok(inTravelCorridor({x: 310, y: 680}, icon, popup, 'bottom'));
    assert.ok(inTravelCorridor({x: 760, y: 663}, icon, popup, 'bottom'));
    assert.ok(!inTravelCorridor({x: 760, y: 695}, icon, popup, 'bottom'));
    assert.ok(!inTravelCorridor({x: 480, y: 720}, icon, popup, 'bottom'));
    assert.ok(!inTravelCorridor({x: 100, y: 680}, icon, popup, 'bottom'));
    assert.ok(!inTravelCorridor({x: 424, y: 800}, icon, popup, 'bottom'));
});

test('thumbnail geometry updates aspect ratio and clips buffer shadows after resizing', () => {
    const frame = {x: 100, y: 100, width: 1000, height: 500};
    const buffer = {x: 90, y: 90, width: 1020, height: 520};
    assert.deepEqual(thumbnailGeometry(frame, buffer, 240, 160), {
        width: 240, height: 120, x: -2, y: -2, bufferWidth: 245, bufferHeight: 125,
    });
    const tall = thumbnailGeometry({...frame, width: 400, height: 800},
        {...buffer, width: 420, height: 820}, 240, 160);
    assert.equal(tall.width, 80);
    assert.equal(tall.height, 160);
    assert.equal(thumbnailGeometry({...frame, width: 0}, buffer, 240, 160), null);
    assert.equal(thumbnailGeometry(frame, buffer, NaN, 160), null);
    assert.equal(thumbnailGeometry(frame, {...buffer, x: Infinity}, 240, 160), null);
});

test('corridor works for all dock edges and monitors with negative coordinates', () => {
    const point = {x: 310, y: 680};
    const transforms = [
        ['bottom', p => p, r => r],
        ['top', p => ({x: p.x, y: -p.y}), r => ({...r, y: -r.y - r.height})],
        ['right', p => ({x: p.y, y: p.x}), r => ({x: r.y, y: r.x, width: r.height, height: r.width})],
        ['left', p => ({x: -p.y, y: p.x}), r => ({x: -r.y - r.height, y: r.x, width: r.height, height: r.width})],
    ];
    for (const [side, transformPoint, transformRect] of transforms)
        assert.ok(inTravelCorridor(transformPoint(point), transformRect(icon), transformRect(popup), side), side);
});

test('overlapping or touching surfaces need no travel corridor', () => {
    assert.ok(!inTravelCorridor({x: 424, y: 700}, icon,
        {...popup, y: 440}, 'bottom'));
    assert.ok(!inTravelCorridor({x: 424, y: 700}, icon,
        {...popup, y: 460}, 'bottom'));
});

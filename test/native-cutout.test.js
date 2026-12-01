/**
 * @jest-environment jsdom
 */
// Full screen in the Android app: the header keeps clear of the camera hole only.

jest.mock('@capacitor/core', () => ({registerPlugin: () => ({get: async () => ({rects: [{left: 20, top: 0, right: 50, bottom: 34}], width: 400, height: 880})})}));

const { notchSides, applyCutout } = require('../src/native-cutout.js');

describe('camera cutout', () => {
    test('a hole at the top left or right pushes the header from that side', () => {
        expect(notchSides({rects: [{left: 20, top: 0, right: 50, bottom: 34}], width: 400, height: 880})).toEqual({left: 58, right: 0});
        expect(notchSides({rects: [{left: 350, top: 0, right: 380, bottom: 34}], width: 400, height: 880})).toEqual({left: 0, right: 58});
    });

    test('a hole in the middle, landscape, or none: nothing to step aside for', () => {
        expect(notchSides({rects: [{left: 185, top: 0, right: 215, bottom: 34}], width: 400, height: 880})).toEqual({left: 0, right: 0});
        expect(notchSides({rects: [{left: 0, top: 20, right: 34, bottom: 50}], width: 880, height: 400})).toEqual({left: 0, right: 0});
        expect(notchSides({rects: [], width: 400, height: 880})).toEqual({left: 0, right: 0});
    });

    test('sets the CSS variables from the phone', async () => {
        await applyCutout();
        expect(document.documentElement.style.getPropertyValue('--notch-left')).toBe('58px');
        expect(document.documentElement.style.getPropertyValue('--notch-right')).toBe('0px');
    });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFeedbackMailto,
  computeCustomAccentTokens,
  DEFAULT_APPEARANCE_CONFIG,
  FEEDBACK_EMAIL,
  getContrastTextColor,
  getMessageBubbleClasses,
  sanitizeAppearanceConfig,
  sanitizeHexColor,
} from '../../core/appearanceStudio.ts';

test('appearanceStudio: defaults include elevated_matte, animatedGlow, global wallpaper, and correct feedback email', () => {
  assert.equal(FEEDBACK_EMAIL, 'sda774214@gmail.com');
  assert.equal(DEFAULT_APPEARANCE_CONFIG.uiTheme, 'elevated_matte');
  assert.equal(DEFAULT_APPEARANCE_CONFIG.animatedGlow, true);
  assert.equal(DEFAULT_APPEARANCE_CONFIG.applyWallpaperGlobally, true);
  assert.equal(DEFAULT_APPEARANCE_CONFIG.glowSpeed, 'calm');
  assert.equal(DEFAULT_APPEARANCE_CONFIG.iconStyle, 'filled');
});

test('appearanceStudio: sanitizeAppearanceConfig guards invalid values, custom colors, and missing images', () => {
  const cleaned = sanitizeAppearanceConfig({
    homeWallpaper: 'custom',
    homeCustomImage: null,
    homeDimOpacity: 99,
    chatWallpaper: 'custom',
    chatCustomImage: 'javascript:alert(1)',
    chatDimOpacity: -5,
    messageColor: 'custom',
    customMessageHex: 'not-a-hex',
    customAccentHex: '#10B981',
    uiTheme: 'unknown',
    iconStyle: 'glass_3d',
    glowSpeed: 'hyper',
    animatedGlow: false,
  });
  assert.equal(cleaned.homeWallpaper, 'default');
  assert.equal(cleaned.chatWallpaper, 'default');
  assert.equal(cleaned.chatCustomImage, null);
  assert.equal(cleaned.homeDimOpacity, 0.75);
  assert.equal(cleaned.chatDimOpacity, 0);
  assert.equal(cleaned.messageColor, 'accent');
  assert.equal(cleaned.customMessageHex, null);
  assert.equal(cleaned.customAccentHex, '#10b981');
  assert.equal(cleaned.uiTheme, 'elevated_matte');
  assert.equal(cleaned.iconStyle, 'glass_3d');
  assert.equal(cleaned.glowSpeed, 'calm');
  assert.equal(cleaned.animatedGlow, false);
});

test('appearanceStudio: custom hex helpers compute contrast and tokens safely', () => {
  assert.equal(sanitizeHexColor('#AbCdEf'), '#abcdef');
  assert.equal(sanitizeHexColor('red'), null);
  assert.equal(getContrastTextColor('#ffffff'), '#0B1220');
  assert.equal(getContrastTextColor('#0f172a'), '#FFFFFF');
  const tokens = computeCustomAccentTokens('#7c3aed', true);
  assert.ok(tokens);
  assert.equal(tokens.accent, '#7c3aed');
  assert.equal(tokens.contrast, '#FFFFFF');
  assert.ok(tokens.glowPrimary.startsWith('rgba('));
});

test('appearanceStudio: getMessageBubbleClasses supports custom hex, elevated_matte, and crystal_glass themes', () => {
  const preset = getMessageBubbleClasses('emerald', 'soft');
  assert.ok(preset.userClass.includes('bg-emerald-600'));
  assert.ok(preset.userClass.includes('rounded-[26px]'));

  const custom = getMessageBubbleClasses('custom', 'elevated_matte', '#9333ea');
  assert.equal(custom.userStyle?.backgroundColor, '#9333ea');
  assert.equal(custom.userStyle?.color, '#FFFFFF');
  assert.ok(custom.aiClass.includes('rounded-[20px]'));

  const crystal = getMessageBubbleClasses('custom', 'crystal_glass', '#0284c7');
  assert.ok(crystal.userClass.includes('smax-crystal-bubble-user'));
  assert.ok(crystal.aiClass.includes('smax-crystal-bubble-ai'));
  assert.ok(String(crystal.userStyle?.backgroundColor).startsWith('rgba('));

  const geo = sanitizeAppearanceConfig({
    homeWallpaper: 'anim_geometry',
    chatWallpaper: 'anim_geometry',
    uiTheme: 'crystal_glass',
    iconStyle: 'glass_3d',
  });
  assert.equal(geo.homeWallpaper, 'anim_geometry');
  assert.equal(geo.chatWallpaper, 'anim_geometry');
  assert.equal(geo.uiTheme, 'crystal_glass');

  const clearOcean = sanitizeAppearanceConfig({
    homeWallpaper: 'anim_ocean',
    chatWallpaper: 'anim_ocean',
    uiTheme: 'clear_glass',
  });
  assert.equal(clearOcean.homeWallpaper, 'anim_ocean');
  assert.equal(clearOcean.chatWallpaper, 'anim_ocean');
  assert.equal(clearOcean.uiTheme, 'clear_glass');

  const clearBubbles = getMessageBubbleClasses('accent', 'clear_glass');
  assert.ok(clearBubbles.userClass.includes('smax-clear-bubble-user'));
  assert.ok(clearBubbles.aiClass.includes('smax-clear-bubble-ai'));
});

test('appearanceStudio: buildFeedbackMailto encodes target email, category, and message', () => {
  const href = buildFeedbackMailto('bug', 'زر القائمة لا يغلق', 'user@example.com');
  assert.ok(href.startsWith('mailto:sda774214@gmail.com?'));
  const decoded = decodeURIComponent(href);
  assert.ok(decoded.includes('بلاغ خطأ'));
  assert.ok(decoded.includes('زر القائمة لا يغلق'));
  assert.ok(decoded.includes('user@example.com'));
});

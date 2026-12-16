const assert = require('node:assert/strict');
const { test } = require('node:test');
const sharp = require('sharp');
const {
    InvalidProfileImageError,
    sanitizeProfileImage
} = require('../utils/profileImage');

const createImage = (format) => sharp({
    create: {
        width: 800,
        height: 400,
        channels: 3,
        background: { r: 30, g: 90, b: 160 }
    }
})[format]().toBuffer();

test('valid PNGs are verified, resized to avatar dimensions, and re-encoded', async () => {
    const source = await createImage('png');
    const uploaded = await sanitizeProfileImage(source, 'image/png', 'avatar.png');
    const metadata = await sharp(uploaded.buffer).metadata();

    assert.equal(uploaded.extension, 'png');
    assert.equal(metadata.format, 'png');
    assert.equal(metadata.width, 512);
    assert.equal(metadata.height, 512);
});

test('JPEG trailing payload is not present in the re-encoded image', async () => {
    const source = await createImage('jpeg');
    const injectedPayload = Buffer.from('<script>not-an-image</script>');
    const uploaded = await sanitizeProfileImage(
        Buffer.concat([source, injectedPayload]),
        'image/jpeg',
        'avatar.jpg'
    );

    assert.equal(uploaded.mimeType, 'image/jpeg');
    assert.equal(uploaded.buffer.includes(injectedPayload), false);
});

test('spoofed content and mismatched extensions are rejected', async () => {
    await assert.rejects(
        sanitizeProfileImage(Buffer.from('not an image'), 'image/jpeg', 'avatar.jpg'),
        InvalidProfileImageError
    );

    const source = await createImage('png');
    await assert.rejects(
        sanitizeProfileImage(source, 'image/png', 'avatar.jpg'),
        InvalidProfileImageError
    );
});

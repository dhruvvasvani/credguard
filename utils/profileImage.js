const path = require('path');
const sharp = require('sharp');

const imageFormats = {
    '.jpg': { format: 'jpeg', mimeType: 'image/jpeg', extension: 'jpg' },
    '.jpeg': { format: 'jpeg', mimeType: 'image/jpeg', extension: 'jpg' },
    '.png': { format: 'png', mimeType: 'image/png', extension: 'png' }
};

class InvalidProfileImageError extends Error {}

const sanitizeProfileImage = async (buffer, mimetype, originalName) => {
    const expected = imageFormats[path.extname(originalName).toLowerCase()];
    if (!expected || expected.mimeType !== mimetype) {
        throw new InvalidProfileImageError('Only JPG, JPEG, or PNG images are allowed');
    }

    const { fileTypeFromBuffer } = await import('file-type');
    const detectedType = await fileTypeFromBuffer(buffer);
    if (!detectedType || detectedType.mime !== expected.mimeType) {
        throw new InvalidProfileImageError('The file contents do not match a JPG or PNG image');
    }

    try {
        const image = sharp(buffer, {
            failOn: 'error',
            limitInputPixels: 20_000_000
        });
        const metadata = await image.metadata();

        if (
            metadata.format !== expected.format ||
            !metadata.width ||
            !metadata.height ||
            (metadata.pages && metadata.pages > 1)
        ) {
            throw new InvalidProfileImageError('Upload a valid, non-animated JPG or PNG image');
        }

        const resized = image
            .rotate()
            .resize({
                width: 512,
                height: 512,
                fit: 'cover'
            });
        const sanitized = expected.format === 'jpeg'
            ? resized.jpeg({ quality: 85, mozjpeg: true })
            : resized.png({ compressionLevel: 9 });

        return {
            buffer: await sanitized.toBuffer(),
            extension: expected.extension,
            mimeType: expected.mimeType
        };
    } catch (error) {
        if (error instanceof InvalidProfileImageError) {
            throw error;
        }
        throw new InvalidProfileImageError('The uploaded file is not a valid JPG or PNG image');
    }
};

module.exports = { InvalidProfileImageError, sanitizeProfileImage };

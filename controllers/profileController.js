const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');
const db = require('../config/db');
const { validationResult } = require('express-validator');
const { InvalidProfileImageError, sanitizeProfileImage } = require('../utils/profileImage');

const avatarDirectory = path.join(__dirname, '..', 'uploads', 'avatars');
const getStoredAvatarFilename = (avatarUrl) => {
    const match = /^uploads\/avatars\/([0-9a-f]{32}\.(jpg|png))$/i.exec(avatarUrl || '');
    return match ? match[1] : null;
};

/**
 * @desc    Get user profile
 * @route   GET /api/profile
 * @access  Private (Requires Token)
 */
const getUserProfile = async (req, res, next) => {
    try {
        // User is attached to req by the protect middleware
        if (!req.user) {
            res.status(404);
            throw new Error('User not found');
        }

        res.json({
            data: {
                id: req.user.id,
                name: req.user.name,
                email: req.user.email,
                phone: req.user.phone,
                age: req.user.age,
                country: req.user.country,
                state: req.user.state,
                city: req.user.city,
                pincode: req.user.pincode,
                photoUrl: req.user.avatar_url ? '/api/profile/avatar' : null,
                created_at: req.user.created_at
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Update user profile (optional fields: age, country, state, city, pincode)
 * @route   PUT /api/profile
 * @access  Private
 */
const updateUserProfile = async (req, res, next) => {
    try {
        // Validate inputs
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { age, country, state, city, pincode } = req.body;
        const userId = req.user.id;

        // Update the optional profile fields
        await db.execute(
            'UPDATE users SET age = ?, country = ?, state = ?, city = ?, pincode = ? WHERE id = ?',
            [age || null, country || null, state || null, city || null, pincode || null, userId]
        );

        // Fetch updated user to return
        const [updatedUsers] = await db.execute(
            'SELECT id, name, email, phone, age, country, state, city, pincode, created_at FROM users WHERE id = ?',
            [userId]
        );

        res.json({
            message: 'Profile updated successfully',
            data: updatedUsers[0]
        });

    } catch (error) {
        next(error);
    }
};

const getProfileAvatar = async (req, res, next) => {
    try {
        const filename = getStoredAvatarFilename(req.user.avatar_url);
        if (!filename) {
            return res.status(404).json({ message: 'Profile avatar not found' });
        }

        const image = await fs.readFile(path.join(avatarDirectory, filename));
        const mimeType = filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
        return res
            .type(mimeType)
            .set('Cache-Control', 'private, no-store')
            .set('Content-Disposition', 'inline')
            .set('X-Content-Type-Options', 'nosniff')
            .send(image);
    } catch (error) {
        if (error.code === 'ENOENT') {
            return res.status(404).json({ message: 'Profile avatar not found' });
        }
        return next(error);
    }
};

const uploadProfileAvatar = async (req, res, next) => {
    if (!req.file) {
        return res.status(400).json({ message: 'Choose a JPG, JPEG, or PNG avatar to upload' });
    }

    let sanitizedImage;
    try {
        sanitizedImage = await sanitizeProfileImage(
            req.file.buffer,
            req.file.mimetype,
            req.file.originalname
        );
    } catch (error) {
        if (error instanceof InvalidProfileImageError) {
            return res.status(400).json({ message: error.message });
        }
        return next(error);
    }

    const filename = `${crypto.randomBytes(16).toString('hex')}.${sanitizedImage.extension}`;
    const filepath = path.join(avatarDirectory, filename);
    const avatarUrl = path.posix.join('uploads', 'avatars', filename);
    try {
        await fs.mkdir(avatarDirectory, { recursive: true });
        await fs.writeFile(filepath, sanitizedImage.buffer, { flag: 'wx' });

        try {
            await db.execute(
                'UPDATE users SET avatar_url = ? WHERE id = ?',
                [avatarUrl, req.user.id]
            );
        } catch (error) {
            try {
                await fs.unlink(filepath);
            } catch (cleanupError) {
                if (cleanupError.code !== 'ENOENT') {
                    console.error('Failed to remove an unregistered avatar:', cleanupError.message);
                }
            }
            throw error;
        }

        const oldFilename = getStoredAvatarFilename(req.user.avatar_url);
        if (oldFilename) {
            try {
                await fs.unlink(path.join(avatarDirectory, oldFilename));
            } catch (error) {
                if (error.code !== 'ENOENT') {
                    console.error('Failed to remove a replaced avatar:', error.message);
                }
            }
        }

        return res.json({
            message: 'Profile avatar updated successfully',
            data: { photoUrl: '/api/profile/avatar' }
        });
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    getUserProfile,
    updateUserProfile,
    getProfileAvatar,
    uploadProfileAvatar
};

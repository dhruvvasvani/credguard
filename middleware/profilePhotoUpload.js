const multer = require('multer');

const allowedTypes = new Set(['image/jpeg', 'image/png']);
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        callback(null, allowedTypes.has(file.mimetype));
    }
}).single('avatar');

const parseProfilePhoto = (req, res, next) => {
    upload(req, res, (error) => {
        if (!error) {
            return next();
        }

        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ message: 'Profile photo must be 5 MB or smaller' });
        }
        return res.status(400).json({ message: 'Upload one JPG, JPEG, or PNG file in the avatar field' });
    });
};

module.exports = { parseProfilePhoto };

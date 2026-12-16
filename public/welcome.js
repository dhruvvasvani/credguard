document.addEventListener('DOMContentLoaded', () => {
    const logoutBtn = document.getElementById('logoutBtn');
    const profileForm = document.getElementById('profileForm');
    const profileError = document.getElementById('profileError');
    const profileSuccess = document.getElementById('profileSuccess');
    const avatarForm = document.getElementById('avatarForm');
    const avatarInput = document.getElementById('avatarInput');
    const avatarPreview = document.getElementById('avatarPreview');
    const avatarError = document.getElementById('avatarError');
    const avatarSuccess = document.getElementById('avatarSuccess');
    const avatarCropEditor = document.getElementById('avatarCropEditor');
    const avatarCropCanvas = document.getElementById('avatarCropCanvas');
    const avatarCropContext = avatarCropCanvas.getContext('2d');
    const avatarZoom = document.getElementById('avatarZoom');
    const avatarApplyCropBtn = document.getElementById('avatarApplyCropBtn');
    const avatarCancelCropBtn = document.getElementById('avatarCancelCropBtn');
    const cropSize = avatarCropCanvas.width;
    let cropImage;
    let cropSourceUrl;
    let croppedFile;
    let croppedPreviewUrl;
    let savedAvatarUrl;
    let cropCenterX = 0;
    let cropCenterY = 0;
    let cropOffsetX = 0;
    let cropOffsetY = 0;
    let cropScale = 1;
    let cropLoadId = 0;
    let draggingCrop = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    async function getCsrfToken() {
        const response = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.message || 'Could not start a secure session');
        }
        return result.csrfToken;
    }

    async function authenticatedFetch(url, options) {
        const response = await fetch(url, options);
        if (response.status !== 401) {
            return response;
        }

        const csrfToken = await getCsrfToken();
        const refreshResponse = await fetch('/api/auth/refresh', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-CSRF-Token': csrfToken }
        });
        if (!refreshResponse.ok) {
            return response;
        }
        return fetch(url, options);
    }

    function getCropScale() {
        return Math.max(
            cropSize / cropImage.naturalWidth,
            cropSize / cropImage.naturalHeight
        ) * Number(avatarZoom.value);
    }

    function clampCropOffset() {
        const width = cropImage.naturalWidth * cropScale;
        const height = cropImage.naturalHeight * cropScale;
        cropOffsetX = Math.min(0, Math.max(cropSize - width, cropOffsetX));
        cropOffsetY = Math.min(0, Math.max(cropSize - height, cropOffsetY));
        cropCenterX = (cropSize / 2 - cropOffsetX) / cropScale;
        cropCenterY = (cropSize / 2 - cropOffsetY) / cropScale;
    }

    function drawCrop() {
        if (!cropImage) {
            return;
        }
        cropScale = getCropScale();
        cropOffsetX = cropSize / 2 - cropCenterX * cropScale;
        cropOffsetY = cropSize / 2 - cropCenterY * cropScale;
        clampCropOffset();

        avatarCropContext.clearRect(0, 0, cropSize, cropSize);
        avatarCropContext.drawImage(
            cropImage,
            cropOffsetX,
            cropOffsetY,
            cropImage.naturalWidth * cropScale,
            cropImage.naturalHeight * cropScale
        );
    }

    function clearCroppedPreview() {
        if (croppedPreviewUrl) {
            URL.revokeObjectURL(croppedPreviewUrl);
            croppedPreviewUrl = null;
        }
        croppedFile = null;
        avatarPreview.src = savedAvatarUrl || '';
        avatarPreview.classList.toggle('hidden', !savedAvatarUrl);
    }

    function resetCropSelection() {
        cropLoadId += 1;
        cropImage = null;
        if (cropSourceUrl) {
            URL.revokeObjectURL(cropSourceUrl);
            cropSourceUrl = null;
        }
        avatarCropEditor.classList.add('hidden');
        avatarInput.value = '';
        clearCroppedPreview();
    }

    avatarInput.addEventListener('change', () => {
        avatarError.textContent = '';
        avatarSuccess.textContent = '';
        const file = avatarInput.files[0];
        if (!file) {
            return;
        }
        if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            avatarError.textContent = 'Choose a JPG or PNG image no larger than 5 MB.';
            resetCropSelection();
            return;
        }
        clearCroppedPreview();
        if (cropSourceUrl) {
            URL.revokeObjectURL(cropSourceUrl);
        }
        const loadId = ++cropLoadId;
        cropSourceUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            if (loadId !== cropLoadId) {
                return;
            }
            URL.revokeObjectURL(cropSourceUrl);
            cropSourceUrl = null;
            if (image.naturalWidth * image.naturalHeight > 20_000_000) {
                avatarError.textContent = 'Choose an image with 20 megapixels or fewer.';
                resetCropSelection();
                return;
            }
            cropImage = image;
            cropCenterX = image.naturalWidth / 2;
            cropCenterY = image.naturalHeight / 2;
            avatarZoom.value = '1';
            avatarCropEditor.classList.remove('hidden');
            drawCrop();
        };
        image.onerror = () => {
            if (loadId === cropLoadId) {
                avatarError.textContent = 'The selected image could not be opened.';
                resetCropSelection();
            }
        };
        image.src = cropSourceUrl;
    });

    avatarZoom.addEventListener('input', drawCrop);

    avatarCropCanvas.addEventListener('pointerdown', (event) => {
        if (!cropImage) {
            return;
        }
        draggingCrop = true;
        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
        avatarCropCanvas.setPointerCapture(event.pointerId);
    });

    avatarCropCanvas.addEventListener('pointermove', (event) => {
        if (!draggingCrop || !cropImage) {
            return;
        }
        const bounds = avatarCropCanvas.getBoundingClientRect();
        cropOffsetX += (event.clientX - lastPointerX) * (cropSize / bounds.width);
        cropOffsetY += (event.clientY - lastPointerY) * (cropSize / bounds.height);
        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
        clampCropOffset();
        drawCrop();
    });

    avatarCropCanvas.addEventListener('pointerup', () => {
        draggingCrop = false;
    });
    avatarCropCanvas.addEventListener('pointercancel', () => {
        draggingCrop = false;
    });

    avatarCropCanvas.addEventListener('keydown', (event) => {
        const step = event.shiftKey ? 10 : 2;
        const directions = {
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
            ArrowLeft: [step, 0],
            ArrowRight: [-step, 0]
        };
        const movement = directions[event.key];
        if (!movement || !cropImage) {
            return;
        }
        cropOffsetX += movement[0];
        cropOffsetY += movement[1];
        clampCropOffset();
        drawCrop();
        event.preventDefault();
    });

    avatarApplyCropBtn.addEventListener('click', () => {
        if (!cropImage) {
            return;
        }
        const mimeType = avatarInput.files[0].type;
        const extension = mimeType === 'image/png' ? 'png' : 'jpg';
        avatarCropCanvas.toBlob((blob) => {
            if (!blob) {
                avatarError.textContent = 'Could not prepare the cropped image. Please try another photo.';
                return;
            }
            if (croppedPreviewUrl) {
                URL.revokeObjectURL(croppedPreviewUrl);
            }
            croppedFile = new File([blob], `avatar.${extension}`, { type: mimeType });
            croppedPreviewUrl = URL.createObjectURL(blob);
            avatarPreview.src = croppedPreviewUrl;
            avatarPreview.classList.remove('hidden');
            avatarCropEditor.classList.add('hidden');
            avatarSuccess.textContent = 'Crop ready. Select Upload Photo to save it.';
            avatarError.textContent = '';
        }, mimeType, mimeType === 'image/jpeg' ? 0.9 : undefined);
    });

    avatarCancelCropBtn.addEventListener('click', () => {
        resetCropSelection();
        avatarError.textContent = '';
        avatarSuccess.textContent = '';
    });

    avatarForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        avatarError.textContent = '';
        avatarSuccess.textContent = '';

        const file = croppedFile;
        if (!file) {
            avatarError.textContent = 'Choose an image and save its crop before uploading.';
            return;
        }

        const button = document.getElementById('avatarSubmitBtn');
        const buttonText = button.querySelector('.btn-text');
        const loader = button.querySelector('.loader');
        button.disabled = true;
        buttonText.classList.add('hidden');
        loader.classList.remove('hidden');

        try {
            const formData = new FormData();
            formData.append('avatar', file);
            const csrfToken = await getCsrfToken();
            const response = await authenticatedFetch('/api/profile/avatar', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'X-CSRF-Token': csrfToken },
                body: formData
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || 'Avatar upload failed');
            }

            savedAvatarUrl = `${result.data.photoUrl}?v=${Date.now()}`;
            avatarPreview.src = savedAvatarUrl;
            avatarPreview.classList.remove('hidden');
            avatarSuccess.textContent = 'Profile photo updated successfully.';
            avatarInput.value = '';
            clearCroppedPreview();
            avatarPreview.src = savedAvatarUrl;
            avatarPreview.classList.remove('hidden');
        } catch (error) {
            avatarError.textContent = error.message;
        } finally {
            button.disabled = false;
            buttonText.classList.remove('hidden');
            loader.classList.add('hidden');
        }
    });
    
    // Logout logic
    logoutBtn.addEventListener('click', async () => {
        try {
            const csrfToken = await getCsrfToken();
            const response = await fetch('/api/auth/logout', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'X-CSRF-Token': csrfToken }
            });
            if (!response.ok) {
                throw new Error('Logout failed. Please try again.');
            }
            window.location.href = '/index.html';
        } catch (error) {
            profileError.textContent = error.message;
        }
    });

    // Fetch Profile and populate form
    async function fetchProfile() {
        try {
            const response = await authenticatedFetch('/api/profile', {
                method: 'GET',
                credentials: 'same-origin'
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message);
            }

            // Display welcome name
            document.getElementById('welcomeName').textContent = result.data.name;
            const wn2 = document.getElementById('welcomeName2');
            if (wn2) wn2.textContent = result.data.name;
            if (result.data.photoUrl) {
                savedAvatarUrl = `${result.data.photoUrl}?v=${Date.now()}`;
                avatarPreview.src = savedAvatarUrl;
                avatarPreview.classList.remove('hidden');
            }

            // Pre-fill optional fields if they exist
            if (result.data.age) document.getElementById('profileAge').value = result.data.age;
            if (result.data.country) document.getElementById('profileCountry').value = result.data.country;
            if (result.data.state) document.getElementById('profileState').value = result.data.state;
            if (result.data.city) document.getElementById('profileCity').value = result.data.city;
            if (result.data.pincode) document.getElementById('profilePincode').value = result.data.pincode;

        } catch (err) {
            console.error('Session expired or invalid:', err);
            window.location.href = '/index.html';
        }
    }

    // Save Profile
    profileForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const btn = document.getElementById('profileSubmitBtn');
        const btnText = btn.querySelector('.btn-text');
        const loader = btn.querySelector('.loader');

        profileError.textContent = '';
        profileSuccess.textContent = '';
        btnText.classList.add('hidden');
        loader.classList.remove('hidden');
        btn.disabled = true;

        const payload = {
            age: document.getElementById('profileAge').value || null,
            country: document.getElementById('profileCountry').value || null,
            state: document.getElementById('profileState').value || null,
            city: document.getElementById('profileCity').value || null,
            pincode: document.getElementById('profilePincode').value || null,
        };

        try {
            const csrfToken = await getCsrfToken();
            const response = await authenticatedFetch('/api/profile', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (!response.ok) {
                if (result.errors && result.errors.length > 0) {
                    throw new Error(result.errors[0].msg);
                }
                throw new Error(result.message || 'Update failed');
            }

            profileSuccess.textContent = 'Profile updated successfully!';

        } catch (err) {
            profileError.textContent = err.message;
        } finally {
            btnText.classList.remove('hidden');
            loader.classList.add('hidden');
            btn.disabled = false;
        }
    });

    fetchProfile();
});

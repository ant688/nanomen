window.nano = (() => {
    let mediaStream;
    let captureCanvas;
    let captureContext;
    let qrBufferCanvas;
    let qrBufferContext;
    let qrImageData;

    return {
        renderQrGrid(canvasId, frames, dimension, count) {
            const canvas = document.getElementById(canvasId);
            if (!canvas) return;
            const quiet = 4;
            const columns = count === 1 ? 1 : 2;
            const rows = Math.ceil(count / columns);
            const cell = dimension + quiet * 2;
            const scale = Math.max(1, Math.floor(1200 / (Math.max(columns, rows) * cell)));
            const width = columns * cell;
            const height = rows * cell;
            if (!qrBufferCanvas) {
                qrBufferCanvas = document.createElement("canvas");
                qrBufferContext = qrBufferCanvas.getContext("2d", { alpha: false });
            }
            if (qrBufferCanvas.width !== width || qrBufferCanvas.height !== height) {
                qrBufferCanvas.width = width;
                qrBufferCanvas.height = height;
                qrImageData = qrBufferContext.createImageData(width, height);
            }
            const pixels = qrImageData.data;
            pixels.fill(255);
            const stride = Math.ceil(dimension * dimension / 8);
            for (let n = 0; n < count; n++) {
                const ox = (n % columns) * cell;
                const oy = Math.floor(n / columns) * cell;
                const offset = n * stride;
                for (let y = 0; y < dimension; y++) {
                    for (let x = 0; x < dimension; x++) {
                        const bit = y * dimension + x;
                        if ((frames[offset + (bit >> 3)] & (1 << (bit & 7))) !== 0) {
                            const pixel = ((oy + y + quiet) * width + ox + x + quiet) * 4;
                            pixels[pixel] = 0;
                            pixels[pixel + 1] = 0;
                            pixels[pixel + 2] = 0;
                        }
                    }
                }
            }
            qrBufferContext.putImageData(qrImageData, 0, 0);

            canvas.width = width * scale;
            canvas.height = height * scale;
            const context = canvas.getContext("2d", { alpha: false });
            context.imageSmoothingEnabled = false;
            context.drawImage(qrBufferCanvas, 0, 0, canvas.width, canvas.height);
        },

        async startCamera(videoId, cameraWidth, captureWidth, frameRate, deviceId) {
            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error("Trình duyệt không hỗ trợ camera. Hãy mở ứng dụng qua HTTPS hoặc localhost.");
            }
            if (mediaStream) {
                for (const track of mediaStream.getTracks()) track.stop();
                mediaStream = null;
            }
            const videoConstraints = {
                width: { ideal: cameraWidth },
                height: { ideal: 720 },
                frameRate: { ideal: frameRate }
            };
            if (deviceId) videoConstraints.deviceId = { exact: deviceId };
            else videoConstraints.facingMode = { ideal: "environment" };
            mediaStream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: videoConstraints
            });
            const video = document.getElementById(videoId);
            video.srcObject = mediaStream;
            await video.play();
            captureCanvas = document.createElement("canvas");
            captureContext = captureCanvas.getContext("2d", { willReadFrequently: true });
            const ratio = Math.min(1, captureWidth / video.videoWidth);
            return {
                width: Math.max(1, Math.round(video.videoWidth * ratio)),
                height: Math.max(1, Math.round(video.videoHeight * ratio))
            };
        },

        captureGray(videoId, maxWidth) {
            const video = document.getElementById(videoId);
            if (!video || !captureContext || !video.videoWidth) return null;
            const ratio = Math.min(1, maxWidth / video.videoWidth);
            const width = Math.max(1, Math.round(video.videoWidth * ratio));
            const height = Math.max(1, Math.round(video.videoHeight * ratio));
            if (captureCanvas.width !== width || captureCanvas.height !== height) {
                captureCanvas.width = width;
                captureCanvas.height = height;
            }
            captureContext.drawImage(video, 0, 0, width, height);
            const rgba = captureContext.getImageData(0, 0, width, height).data;
            const gray = new Uint8Array(width * height);
            for (let p = 0, i = 0; i < gray.length; i++, p += 4) {
                gray[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8;
            }
            return gray;
        },

        stopCamera(videoId) {
            if (mediaStream) {
                for (const track of mediaStream.getTracks()) track.stop();
                mediaStream = null;
            }
            const video = document.getElementById(videoId);
            if (video) video.srcObject = null;
            captureCanvas = null;
            captureContext = null;
        },

        async getCameras() {
            const devices = await navigator.mediaDevices.enumerateDevices();
            return devices
                .filter(device => device.kind === "videoinput")
                .map((device, index) => ({
                    deviceId: device.deviceId,
                    label: device.label || `Camera ${index + 1}`
                }));
        },

        async copyText(text) {
            if (!navigator.clipboard?.writeText) return false;
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch {
                return false;
            }
        },

        async shareUrl(url, title) {
            if (typeof navigator.share !== "function") return "unsupported";
            try {
                await navigator.share({ title, url });
                return "shared";
            } catch (error) {
                if (error?.name === "AbortError") return "cancelled";
                throw error;
            }
        },

        openShareDialog() {
            const dialog = document.getElementById("share-dialog");
            if (!dialog.open) dialog.showModal();
        },

        closeShareDialog() {
            const dialog = document.getElementById("share-dialog");
            if (dialog.open) dialog.close();
        },

        async toggleFullscreen(elementId) {
            const element = document.getElementById(elementId);
            if (!element) return;
            if (document.fullscreenElement === element) {
                await document.exitFullscreen();
                return;
            }
            if (element.requestFullscreen) await element.requestFullscreen();
            else element.classList.toggle("is-fullscreen");
        },

        createPreview(contentType, bytes) {
            return URL.createObjectURL(new Blob([bytes], { type: contentType || "application/octet-stream" }));
        },

        revokePreview(url) {
            URL.revokeObjectURL(url);
        },

        getPreference(key) {
            try {
                return localStorage.getItem(`nanomen:${key}`);
            } catch {
                return null;
            }
        },

        setPreference(key, value) {
            try {
                localStorage.setItem(`nanomen:${key}`, value);
            } catch {
                return false;
            }
            return true;
        },

        setLanguage(language) {
            document.documentElement.lang = language;
        },

        downloadFile(name, contentType, bytes) {
            const blob = new Blob([bytes], { type: contentType || "application/octet-stream" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
    };
})();

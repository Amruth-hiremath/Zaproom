// app.js - Homepage functionality (Stage 1)

class ZaproomApp {
    constructor() {
        this.init();
    }

    init() {
        this.bindEvents();
        this.initTheme();
    }

    bindEvents() {
        // Create Room form
        const createRoomForm = document.getElementById('createRoomForm');
        if (createRoomForm) {
            createRoomForm.addEventListener('submit', (e) => this.createRoom(e));
        }

        // Join Room form
        const joinRoomForm = document.getElementById('joinRoomForm');
        if (joinRoomForm) {
            joinRoomForm.addEventListener('submit', (e) => this.joinRoom(e));
        }

        // Format room ID input as user types
        const roomIdInput = document.getElementById('roomIdInput');
        if (roomIdInput) {
            roomIdInput.addEventListener('input', (e) => this.formatRoomIdInput(e));
        }

        // Theme toggle
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }
    }

    /**
     * Initialize theme system
     */
    initTheme() {
        const savedTheme = localStorage.getItem('zaproom-theme') || 'light';
        this.setTheme(savedTheme);
    }

    /**
     * Toggle between light and dark theme
     */
    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
        const newTheme = currentTheme === 'light' ? 'dark' : 'light';
        this.setTheme(newTheme);
    }

    /**
     * Set theme and update UI
     */
    setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('zaproom-theme', theme);

        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.textContent = theme === 'light' ? '🌙' : '☀️';
        }
    }

    /**
     * Generate a unique room ID
     * Creates a 6-character alphanumeric string (uppercase)
     */
    generateRoomId() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let result = '';
        for (let i = 0; i < 6; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return result;
    }

    /**
     * Create a new room and redirect to it
     */
    async createRoom(event) {
        event.preventDefault();

        const createBtn = event.target.querySelector('.primary-btn');
        const roomNameInput = document.getElementById('roomNameInput');
        const roomName = roomNameInput ? roomNameInput.value.trim() : '';

        try {
            // Show loading state
            createBtn.classList.add('loading');
            createBtn.textContent = 'Creating Room...';
            createBtn.disabled = true;

            // Generate unique room ID
            const roomId = this.generateRoomId();

            // Optional: Check if room already exists (for extra safety)
            const roomExists = await this.checkRoomExists(roomId);
            if (roomExists) {
                // If by chance the room exists, generate a new one
                return this.createRoom(event);
            }

            // Initialize room in database with optional name
            await this.initializeRoom(roomId, roomName);

            // Redirect to the new room
            window.location.href = `/r/${roomId}`;

        } catch (error) {
            console.error('Error creating room:', error);
            alert('Failed to create room. Please try again.');

            // Reset button state
            createBtn.classList.remove('loading');
            createBtn.textContent = 'Create Room';
            createBtn.disabled = false;
        }
    }

    /**
     * Initialize a new room in the database
     */
    async initializeRoom(roomId, roomName = '') {
        if (!window.firebaseDB) {
            throw new Error('Firebase not initialized');
        }

        // Get or create persistent user ID
        let creatorId = localStorage.getItem('zaproom-user-id');
        if (!creatorId) {
            creatorId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('zaproom-user-id', creatorId);
        }

        const roomData = {
            createdAt: firebase.database.ServerValue.TIMESTAMP,
            messageCount: 0,
            lastActivity: firebase.database.ServerValue.TIMESTAMP,
            name: roomName || `Room ${roomId}`,
            id: roomId,
            createdBy: creatorId
        };

        await window.firebaseDB.ref(`rooms/${roomId}`).set(roomData);

        // Store the creator ID in session storage for verification
        sessionStorage.setItem(`room_${roomId}_creator`, creatorId);
    }

    /**
     * Join an existing room
     */
    async joinRoom(event) {
        event.preventDefault();

        const roomIdInput = document.getElementById('roomIdInput');
        const roomId = roomIdInput.value.trim().toUpperCase();

        // Validate room ID format
        if (!this.isValidRoomId(roomId)) {
            alert('Please enter a valid 6-character room ID');
            roomIdInput.focus();
            return;
        }

        // Show loading state
        const submitBtn = event.target.querySelector('button[type="submit"]');
        const originalText = submitBtn.textContent;
        submitBtn.textContent = 'Checking room...';
        submitBtn.disabled = true;

        try {
            // Check if room actually exists
            const roomExists = await this.checkRoomExists(roomId);

            if (!roomExists) {
                alert('Room not found! Please check the room ID or create a new room.');
                roomIdInput.focus();
                return;
            }

            // Redirect to existing room
            window.location.href = `/r/${roomId}`;

        } catch (error) {
            console.error('Error checking room:', error);
            alert('Error connecting to room. Please try again.');
        } finally {
            // Restore button state
            submitBtn.textContent = originalText;
            submitBtn.disabled = false;
        }
    }

    /**
     * Check if a room exists in the database
     */
    async checkRoomExists(roomId) {
        try {
            if (!window.firebaseDB) {
                return false;
            }

            const roomRef = window.firebaseDB.ref(`rooms/${roomId}`);
            const snapshot = await roomRef.once('value');
            return snapshot.exists();
        } catch (error) {
            console.error('Error checking room existence:', error);
            return false;
        }
    }

    /**
     * Format room ID input as user types
     */
    formatRoomIdInput(event) {
        const input = event.target;
        let value = input.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

        // Limit to 6 characters
        if (value.length > 6) {
            value = value.substring(0, 6);
        }

        input.value = value;
    }

    /**
     * Validate room ID format
     */
    isValidRoomId(roomId) {
        const pattern = /^[A-Z0-9]{6}$/;
        return pattern.test(roomId);
    }

    /**
     * Check if a room already exists in the database
     */
    async checkRoomExists(roomId) {
        try {
            const snapshot = await window.firebaseDB.ref(`rooms/${roomId}`).once('value');
            return snapshot.exists();
        } catch (error) {
            console.error('Error checking room existence:', error);
            return false;
        }
    }


}

// Initialize the app when the DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new ZaproomApp();
});

// room.js - Chatroom functionality (Stage 2)

class ZaproomChat {
    constructor() {
        this.roomId = this.extractRoomId();
        this.clientId = this.getOrCreateClientId();
        this.nickname = this.getOrCreateNickname();
        this.messagesRef = null;
        this.presenceRef = null;
        this.pinnedRef = null;
        this.isConnected = false;
        this.typingTimeout = null;
        this.lastTypingTime = 0;
        this.isRoomCreator = false;
        this.pinnedMessages = new Map();

        this.init();
    }

    init() {
        this.validateRoom();
        this.setupUI();
        this.bindEvents();
        this.connectToRoom();
        this.setupPresence();
        this.setupPinnedMessages();
        this.initTheme();
    }

    /**
     * Extract room ID from URL path
     */
    extractRoomId() {
        const path = window.location.pathname;
        const roomId = path.split('/r/')[1];

        if (!roomId || !this.isValidRoomId(roomId)) {
            alert('Invalid room ID');
            window.location.href = '/';
            return null;
        }

        return roomId.toUpperCase();
    }

    /**
     * Validate room ID format
     */
    isValidRoomId(roomId) {
        const pattern = /^[A-Za-z0-9]{6}$/;
        return pattern.test(roomId);
    }

    /**
     * Get or create unique client ID for this browser
     */
    getOrCreateClientId() {
        let clientId = localStorage.getItem('zaproom-user-id');
        if (!clientId) {
            clientId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('zaproom-user-id', clientId);
        }
        return clientId;
    }

    /**
     * Get or create anonymous nickname for this client
     */
    getOrCreateNickname() {
        let nickname = localStorage.getItem(`zaproom_nickname_${this.roomId}`);
        if (!nickname) {
            nickname = this.generateAnonymousNickname();
            localStorage.setItem(`zaproom_nickname_${this.roomId}`, nickname);
        }
        return nickname;
    }

    /**
     * Generate a fun anonymous nickname
     */
    generateAnonymousNickname() {
        const adjectives = ['Swift', 'Bright', 'Cool', 'Clever', 'Quick', 'Wise', 'Bold', 'Calm', 'Kind', 'Sharp'];
        const animals = ['Fox', 'Wolf', 'Eagle', 'Lion', 'Bear', 'Tiger', 'Hawk', 'Owl', 'Lynx', 'Raven'];

        const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
        const animal = animals[Math.floor(Math.random() * animals.length)];
        const number = Math.floor(Math.random() * 99) + 1;

        return `${adjective}${animal}${number}`;
    }

    /**
     * Setup UI elements
     */
    setupUI() {
        document.getElementById('roomId').textContent = this.roomId;
        document.title = `Zaproom - ${this.roomId}`;

        // Load and display room name if available
        this.loadRoomName();
    }

    /**
     * Load room name from database
     */
    async loadRoomName() {
        try {
            const roomRef = window.firebaseDB.ref(`rooms/${this.roomId}/name`);
            const snapshot = await roomRef.once('value');
            const roomName = snapshot.val();

            if (roomName && roomName !== `Room ${this.roomId}`) {
                // Update UI to show custom room name
                const roomTitleElement = document.querySelector('.room-title');
                if (roomTitleElement) {
                    roomTitleElement.innerHTML = `
                        <span class="room-icon">⚡</span>
                        ${this.escapeHtml(roomName)} <span class="room-id-small">(${this.roomId})</span>
                    `;
                }
                document.title = `Zaproom - ${roomName}`;
            }
        } catch (error) {
            console.error('Error loading room name:', error);
        }
    }

    /**
     * Bind event listeners
     */
    bindEvents() {
        // Message form submission
        const messageForm = document.getElementById('messageForm');
        messageForm.addEventListener('submit', (e) => this.sendMessage(e));

        // Share room button
        const shareBtn = document.getElementById('shareRoomBtn');
        shareBtn.addEventListener('click', () => this.shareRoom());

        // Delete room button (only visible to room creator)
        const deleteRoomBtn = document.getElementById('deleteRoomBtn');
        deleteRoomBtn.addEventListener('click', () => this.confirmDeleteRoom());

        // Typing indicators
        const messageInput = document.getElementById('messageInput');
        messageInput.addEventListener('input', () => {
            this.handleTyping();
            this.autoResizeTextarea(messageInput);
        });

        // Format toggle button - show on hover
        const formatToggle = document.getElementById('formatToggle');
        const formattingHelp = document.getElementById('formattingHelp');

        formatToggle.addEventListener('mouseenter', () => {
            formattingHelp.classList.add('show');
        });

        formatToggle.addEventListener('mouseleave', () => {
            // Add a small delay to allow moving to the help popup
            setTimeout(() => {
                if (!formattingHelp.matches(':hover') && !formatToggle.matches(':hover')) {
                    formattingHelp.classList.remove('show');
                }
            }, 100);
        });

        formattingHelp.addEventListener('mouseenter', () => {
            formattingHelp.classList.add('show');
        });

        formattingHelp.addEventListener('mouseleave', () => {
            formattingHelp.classList.remove('show');
        });

        // Clear pinned messages
        const clearPinnedBtn = document.getElementById('clearPinnedBtn');
        if (clearPinnedBtn) {
            clearPinnedBtn.addEventListener('click', () => this.clearPinnedMessages());
        }

        // Enter key handling
        messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage(e);
            }
        });

        // Connection monitoring
        window.addEventListener('online', () => this.updateConnectionStatus(true));
        window.addEventListener('offline', () => this.updateConnectionStatus(false));

        // Cleanup on page unload
        window.addEventListener('beforeunload', () => this.cleanup());

        // Hide reaction pickers when clicking outside
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.reaction-picker') && !e.target.closest('.react-btn')) {
                document.querySelectorAll('.reaction-picker.show').forEach(picker => {
                    picker.classList.remove('show');
                });
            }
        });
    }

    /**
     * Validate that the room exists (don't create if it doesn't)
     */
    async validateRoom() {
        try {
            const roomRef = window.firebaseDB.ref(`rooms/${this.roomId}`);
            const snapshot = await roomRef.once('value');

            if (!snapshot.exists()) {
                // Room doesn't exist - show error and redirect
                this.showNotification('Room not found! This room may have been deleted or never existed.', 'error');
                setTimeout(() => {
                    window.location.href = '/';
                }, 3000);
                return;
            }

            // Room exists - check if current user is the room creator
            const roomData = snapshot.val();
            const sessionCreatorId = sessionStorage.getItem(`room_${this.roomId}_creator`);

            // Only show delete button if user is the actual creator
            if (roomData.createdBy && (roomData.createdBy === this.clientId || roomData.createdBy === sessionCreatorId)) {
                this.showDeleteButton();
            }
        } catch (error) {
            console.error('Error validating room:', error);
            this.showNotification('Error connecting to room', 'error');
        }
    }

    /**
     * Create a new room in the database
     */
    async createRoom() {
        const roomData = {
            createdAt: firebase.database.ServerValue.TIMESTAMP,
            messageCount: 0,
            lastActivity: firebase.database.ServerValue.TIMESTAMP,
            name: `Room ${this.roomId}`,
            id: this.roomId,
            createdBy: this.clientId
        };

        try {
            await window.firebaseDB.ref(`rooms/${this.roomId}`).set(roomData);
            console.log(`Room ${this.roomId} created successfully`);
        } catch (error) {
            console.error('Error creating room:', error);
            throw error;
        }
    }

    /**
     * Connect to the room and setup real-time listeners
     */
    connectToRoom() {
        this.updateConnectionStatus(true);

        // Setup messages reference with query for last 50 messages
        this.messagesRef = window.firebaseDB
            .ref(`rooms/${this.roomId}/messages`)
            .orderByChild('timestamp')
            .limitToLast(50);

        // Listen for new messages
        this.messagesRef.on('child_added', (snapshot) => {
            this.handleNewMessage(snapshot);
        });

        // Listen for message updates (reactions, etc.)
        this.messagesRef.on('child_changed', (snapshot) => {
            this.handleMessageUpdate(snapshot);
        });

        // Listen for connection status
        const connectedRef = window.firebaseDB.ref('.info/connected');
        connectedRef.on('value', (snapshot) => {
            this.isConnected = snapshot.val() === true;
            this.updateConnectionStatus(this.isConnected);
        });

        // Setup presence monitoring
        this.setupPresenceMonitoring();

        // Hide welcome message when first real message arrives
        this.hideWelcomeMessage();
    }

    /**
     * Setup user presence tracking
     */
    setupPresence() {
        this.presenceRef = window.firebaseDB.ref(`rooms/${this.roomId}/presence/${this.clientId}`);

        // Set user as online
        const presenceData = {
            nickname: this.nickname,
            joinedAt: firebase.database.ServerValue.TIMESTAMP,
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        };

        this.presenceRef.set(presenceData);

        // Remove user when they disconnect
        this.presenceRef.onDisconnect().remove();

        // Update last seen periodically
        setInterval(() => {
            if (this.isConnected) {
                this.presenceRef.update({
                    lastSeen: firebase.database.ServerValue.TIMESTAMP
                });
            }
        }, 30000); // Update every 30 seconds
    }

    /**
     * Setup presence monitoring for online count
     */
    setupPresenceMonitoring() {
        const presenceRef = window.firebaseDB.ref(`rooms/${this.roomId}/presence`);

        presenceRef.on('value', (snapshot) => {
            const presence = snapshot.val() || {};
            const onlineCount = Object.keys(presence).length;
            document.getElementById('onlineCount').textContent = onlineCount;
        });
    }

    /**
     * Setup pinned messages functionality
     */
    setupPinnedMessages() {
        this.pinnedRef = window.firebaseDB.ref(`rooms/${this.roomId}/pinned`);

        // Listen for pinned messages changes
        this.pinnedRef.on('value', (snapshot) => {
            const pinnedData = snapshot.val() || {};
            this.pinnedMessages.clear();

            Object.entries(pinnedData).forEach(([messageId, data]) => {
                this.pinnedMessages.set(messageId, data);
            });

            this.displayPinnedMessages();
        });

        // Check if user is room creator (first to join)
        this.checkRoomCreatorStatus();
    }

    /**
     * Check if current user is the room creator
     */
    async checkRoomCreatorStatus() {
        try {
            const roomRef = window.firebaseDB.ref(`rooms/${this.roomId}`);
            const snapshot = await roomRef.once('value');
            const roomData = snapshot.val();

            if (roomData && roomData.creator === this.clientId) {
                this.isRoomCreator = true;
            } else if (!roomData.creator) {
                // Set current user as creator if none exists
                await roomRef.update({ creator: this.clientId });
                this.isRoomCreator = true;
            }
        } catch (error) {
            console.error('Error checking room creator status:', error);
        }
    }

    /**
     * Format message text with Markdown-like syntax
     */
    formatMessageText(text) {
        // Store code blocks temporarily and replace them with placeholders
        const codeBlocks = [];
        const originalCodeContents = []; // Store original unescaped code for copying
        let codeBlockIndex = 0;

        // Handle code blocks first BEFORE escaping HTML
        // More flexible regex that handles various line ending combinations
        text = text.replace(/```(\w+)?\s*([\s\S]*?)```/g, (match, language, code) => {
            const lang = language || 'text';
            const codeId = 'code_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

            // Store original code for copying (preserve exact formatting)
            const originalCode = code.trim(); // Only trim start/end whitespace
            originalCodeContents[codeId] = originalCode;

            // Escape HTML in the code content for display
            const escapedCode = this.escapeHtml(originalCode);

            const codeBlockHtml = `<div class="code-block" data-language="${lang}">
                <div class="code-header">
                    <div class="language-label">
                        <span class="code-icon"></span>
                        <span>${lang}</span>
                    </div>
                    <button class="copy-code-btn" data-code-id="${codeId}" title="Copy code">
                        <span class="copy-icon">Copy code</span>
                    </button>
                </div>
                <div class="code-content">
                    <pre id="${codeId}" data-original-code="${this.escapeHtml(originalCode)}"><code class="language-${lang}">${escapedCode}</code></pre>
                </div>
            </div>`;

            // Store the code block and return a placeholder
            const placeholder = `__CODEBLOCK_${codeBlockIndex}__`;
            codeBlocks[codeBlockIndex] = codeBlockHtml;
            codeBlockIndex++;
            return placeholder;
        });

        // Now escape HTML for the remaining text (non-code parts)
        text = this.escapeHtml(text);

        // Handle inline code (`code`) - but not if it's part of a code block placeholder
        text = text.replace(/`([^`]+)`/g, (match, code) => {
            // Don't process if it's part of a code block placeholder
            if (match.includes('__CODEBLOCK_')) return match;
            return `<code class="inline-code">${code}</code>`;
        });

        // Handle bold (**text**)
        text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

        // Handle italic (*text*)
        text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');

        // Handle line breaks while preserving code block formatting
        text = text.replace(/\n/g, '<br>');

        // Restore code blocks
        for (let i = 0; i < codeBlocks.length; i++) {
            text = text.replace(`__CODEBLOCK_${i}__`, codeBlocks[i]);
        }

        return text;
    }    /**
     * Copy code block with preserved formatting
     */
    async copyCodeBlock(codeId) {
        try {
            const codeElement = document.getElementById(codeId);
            if (!codeElement) return;

            // Try to get original code from data attribute first, fallback to textContent
            let code = codeElement.getAttribute('data-original-code');
            if (code) {
                // Decode HTML entities back to original characters
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = code;
                code = tempDiv.textContent;
            } else {
                // Fallback to textContent
                code = codeElement.textContent;
            }

            // Copy to clipboard with preserved formatting
            await navigator.clipboard.writeText(code);

            // Visual feedback
            const copyBtn = document.querySelector(`[data-code-id="${codeId}"]`);
            if (copyBtn) {
                const originalContent = copyBtn.innerHTML;
                copyBtn.innerHTML = '<span class="copy-icon">Copied!</span>';
                copyBtn.classList.add('copied');

                setTimeout(() => {
                    copyBtn.innerHTML = originalContent;
                    copyBtn.classList.remove('copied');
                }, 2000);
            }

        } catch (error) {
            console.error('Failed to copy code:', error);
            // Fallback: select the text
            const codeElement = document.getElementById(codeId);
            if (codeElement) {
                const range = document.createRange();
                range.selectNodeContents(codeElement);
                window.getSelection().removeAllRanges();
                window.getSelection().addRange(range);
                this.showNotification('Code selected! Press Ctrl+C to copy', 'info');
            }
        }
    }

    /**
     * Toggle formatting help visibility
     */
    toggleFormattingHelp() {
        const formattingHelp = document.getElementById('formattingHelp');
        const isVisible = formattingHelp.classList.contains('show');

        if (isVisible) {
            formattingHelp.classList.remove('show');
        } else {
            formattingHelp.classList.add('show');
        }
    }

    /**
     * Pin a message
     */
    async pinMessage(messageId, messageData) {
        if (!this.isRoomCreator) {
            this.showNotification('Only the room creator can pin messages', 'error');
            return;
        }

        try {
            await this.pinnedRef.child(messageId).set({
                ...messageData,
                pinnedAt: firebase.database.ServerValue.TIMESTAMP,
                pinnedBy: this.clientId
            });

            this.showNotification('Message pinned!', 'success');
        } catch (error) {
            console.error('Error pinning message:', error);
            this.showNotification('Failed to pin message', 'error');
        }
    }

    /**
     * Unpin a message
     */
    async unpinMessage(messageId) {
        if (!this.isRoomCreator) {
            this.showNotification('Only the room creator can unpin messages', 'error');
            return;
        }

        try {
            await this.pinnedRef.child(messageId).remove();
            this.showNotification('Message unpinned!', 'success');
        } catch (error) {
            console.error('Error unpinning message:', error);
            this.showNotification('Failed to unpin message', 'error');
        }
    }

    /**
     * Clear all pinned messages
     */
    async clearPinnedMessages() {
        if (!this.isRoomCreator) {
            this.showNotification('Only the room creator can clear pinned messages', 'error');
            return;
        }

        try {
            await this.pinnedRef.remove();
            this.showNotification('All pinned messages cleared!', 'success');
        } catch (error) {
            console.error('Error clearing pinned messages:', error);
            this.showNotification('Failed to clear pinned messages', 'error');
        }
    }

    /**
     * Toggle reaction picker visibility
     */
    toggleReactionPicker(messageId) {
        const picker = document.getElementById(`picker-${messageId}`);
        if (picker) {
            const isVisible = picker.classList.contains('show');

            // Hide all other pickers
            document.querySelectorAll('.reaction-picker.show').forEach(p => {
                p.classList.remove('show');
            });

            if (!isVisible) {
                picker.classList.add('show');
            }
        }
    }

    /**
     * Hide reaction picker
     */
    hideReactionPicker(messageId) {
        const picker = document.getElementById(`picker-${messageId}`);
        if (picker) {
            picker.classList.remove('show');
        }
    }

    /**
     * Add or toggle a reaction to a message
     */
    async addReaction(messageId, emoji) {
        try {
            const reactionRef = window.firebaseDB.ref(`rooms/${this.roomId}/messages/${messageId}/reactions/${emoji}`);
            const snapshot = await reactionRef.once('value');
            const currentReactions = snapshot.val() || {};

            // Check if user already reacted with this emoji
            if (currentReactions[this.clientId]) {
                // Remove reaction
                await reactionRef.child(this.clientId).remove();
            } else {
                // Add reaction
                await reactionRef.child(this.clientId).set({
                    nickname: this.nickname,
                    timestamp: firebase.database.ServerValue.TIMESTAMP
                });
            }

        } catch (error) {
            console.error('Error adding reaction:', error);
            this.showNotification('Failed to add reaction', 'error');
        }
    }

    /**
     * Toggle a reaction (same as addReaction but with different name for clarity)
     */
    async toggleReaction(messageId, emoji) {
        await this.addReaction(messageId, emoji);
    }

    /**
     * Render reactions for a message
     */
    renderReactions(reactions, messageId) {
        if (!reactions || Object.keys(reactions).length === 0) {
            return '<div class="message-reactions"></div>';
        }

        const reactionsHtml = Object.entries(reactions)
            .filter(([emoji, users]) => Object.keys(users).length > 0)
            .map(([emoji, users]) => {
                const count = Object.keys(users).length;
                const userReacted = users[this.clientId] ? 'user-reacted' : '';
                return `
                    <div class="reaction-item ${userReacted}" data-emoji="${emoji}">
                        <span class="reaction-emoji">${emoji}</span>
                        <span class="reaction-count">${count}</span>
                    </div>
                `;
            })
            .join('');

        return `<div class="message-reactions">${reactionsHtml}</div>`;
    }

    /**
     * Display pinned messages
     */
    displayPinnedMessages() {
        const pinnedContainer = document.getElementById('pinnedMessages');
        const pinnedContent = document.getElementById('pinnedContent');

        if (this.pinnedMessages.size === 0) {
            pinnedContainer.style.display = 'none';
            return;
        }

        pinnedContainer.style.display = 'block';
        pinnedContent.innerHTML = '';

        // Sort pinned messages by pinned time
        const sortedPinned = Array.from(this.pinnedMessages.entries())
            .sort(([, a], [, b]) => a.pinnedAt - b.pinnedAt);

        sortedPinned.forEach(([messageId, data]) => {
            const pinnedDiv = document.createElement('div');
            pinnedDiv.className = 'pinned-message';
            pinnedDiv.innerHTML = `
                <div class="message-content">${this.formatMessageText(data.text)}</div>
                <div class="pinned-meta">
                    <small>by ${data.nickname} • ${new Date(data.timestamp).toLocaleTimeString()}</small>
                    ${this.isRoomCreator ? `<button class="unpin-btn" data-message-id="${messageId}" title="Unpin">📌</button>` : ''}
                </div>
            `;

            // Add event listener for unpin button
            if (this.isRoomCreator) {
                const unpinBtn = pinnedDiv.querySelector('.unpin-btn');
                if (unpinBtn) {
                    unpinBtn.addEventListener('click', () => {
                        this.unpinMessage(messageId);
                    });
                }
            }

            pinnedContent.appendChild(pinnedDiv);
        });
    }

    /**
     * Handle new incoming messages
     */
    handleNewMessage(snapshot) {
        const message = snapshot.val();
        const messageId = snapshot.key;

        // Check if message should be expired (24 hours old)
        const messageAge = Date.now() - message.timestamp;
        const twentyFourHours = 24 * 60 * 60 * 1000;

        if (messageAge > twentyFourHours) {
            // Remove expired message
            this.removeExpiredMessage(messageId);
            return;
        }

        this.displayMessage(message, messageId);
    }

    /**
     * Handle message updates (reactions, etc.)
     */
    handleMessageUpdate(snapshot) {
        const message = snapshot.val();
        const messageId = snapshot.key;

        // Find existing message element
        const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
        if (messageElement) {
            // Update reactions
            const reactions = message.reactions || {};
            const reactionsContainer = messageElement.querySelector('.message-reactions');
            if (reactionsContainer) {
                reactionsContainer.outerHTML = this.renderReactions(reactions, messageId);

                // Re-add event listeners for reactions
                const newReactionItems = messageElement.querySelectorAll('.reaction-item');
                newReactionItems.forEach(item => {
                    item.addEventListener('click', () => {
                        const emoji = item.dataset.emoji;
                        this.toggleReaction(messageId, emoji);
                    });
                });
            }
        }
    }

    /**
     * Display a message in the chat
     */
    displayMessage(message, messageId) {
        const messagesArea = document.getElementById('messagesArea');
        const isOwnMessage = message.clientId === this.clientId;
        const isPinned = this.pinnedMessages.has(messageId);

        // Create message element
        const messageElement = document.createElement('div');
        messageElement.className = `message ${isOwnMessage ? 'own' : 'other'}`;
        messageElement.dataset.messageId = messageId;

        // Format timestamp
        const timestamp = new Date(message.timestamp);
        const timeString = timestamp.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });

        // Create pin actions for room creator (top-right corner)
        const pinActions = this.isRoomCreator && !isPinned ? `
            <div class="message-actions">
                <button class="pin-btn" data-message-id="${messageId}" title="Pin message">📌</button>
            </div>
        ` : '';

        // Create reaction section (below message content)
        const reactionSection = `
            <div class="message-reaction-section" style="position: relative; text-align: center; margin-top: 8px;">
                <button class="react-btn" data-message-id="${messageId}" title="Add reaction" style="position: relative;">😊</button>
                <div class="reaction-picker" id="picker-${messageId}">
                    <button class="reaction-option" data-emoji="👍">👍</button>
                    <button class="reaction-option" data-emoji="❤️">❤️</button>
                    <button class="reaction-option" data-emoji="😂">😂</button>
                    <button class="reaction-option" data-emoji="😮">😮</button>
                    <button class="reaction-option" data-emoji="😢">😢</button>
                    <button class="reaction-option" data-emoji="🔥">🔥</button>
                </div>
            </div>
        `;

        // Get existing reactions for this message
        const reactions = message.reactions || {};
        const reactionsHtml = this.renderReactions(reactions, messageId);

        messageElement.innerHTML = `
            <div class="message-header">
                ${isOwnMessage ? 'You' : message.nickname} • ${timeString}
                ${isPinned ? '<span class="pinned-indicator" title="Pinned message">📌</span>' : ''}
            </div>
            <div class="message-bubble">
                <div class="message-content">${this.formatMessageText(message.text)}</div>
                ${pinActions}
            </div>
            ${reactionSection}
            ${reactionsHtml}
        `;

        // Add event listeners for pin button and reactions
        if (this.isRoomCreator && !isPinned) {
            const pinBtn = messageElement.querySelector('.pin-btn');
            if (pinBtn) {
                pinBtn.addEventListener('click', () => {
                    this.pinMessage(messageId, message);
                });
            }
        }

        // Add event listener for reaction button
        const reactBtn = messageElement.querySelector('.react-btn');
        if (reactBtn) {
            reactBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleReactionPicker(messageId);
            });
        }

        // Add event listeners for reaction options
        const reactionOptions = messageElement.querySelectorAll('.reaction-option');
        reactionOptions.forEach(option => {
            option.addEventListener('click', (e) => {
                e.stopPropagation();
                const emoji = option.dataset.emoji;
                this.addReaction(messageId, emoji);
                this.hideReactionPicker(messageId);
            });
        });

        // Add event listeners for existing reactions
        const reactionItems = messageElement.querySelectorAll('.reaction-item');
        reactionItems.forEach(item => {
            item.addEventListener('click', () => {
                const emoji = item.dataset.emoji;
                this.toggleReaction(messageId, emoji);
            });
        });

        // Remove welcome message with fade animation if it exists
        const welcomeMessage = messagesArea.querySelector('.welcome-message');
        if (welcomeMessage) {
            welcomeMessage.style.transition = 'all 0.5s ease';
            welcomeMessage.style.opacity = '0';
            welcomeMessage.style.transform = 'scale(0.95)';
            setTimeout(() => welcomeMessage.remove(), 500);
        }

        // Add message to chat with staggered animation
        messagesArea.appendChild(messageElement);

        // Trigger animation with slight delay for smoother effect
        setTimeout(() => {
            messageElement.style.animationDelay = '0.1s';
        }, 10);

        // Scroll to bottom with smooth animation
        this.scrollToBottom();

        // Setup auto-removal for this message
        this.scheduleMessageRemoval(messageId, message.timestamp);

        // Add event listeners for copy buttons in the message
        const copyButtons = messageElement.querySelectorAll('.copy-code-btn');
        copyButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.copyCodeBlock(btn.dataset.codeId);
            });
        });
    }

    /**
     * Send a new message
     */
    async sendMessage(event) {
        event.preventDefault();

        const messageInput = document.getElementById('messageInput');
        const sendBtn = document.getElementById('sendBtn');
        const messageText = messageInput.value.trim();

        if (!messageText || !this.isConnected) {
            // Add shake animation for invalid attempts
            messageInput.style.animation = 'shake 0.5s ease-in-out';
            setTimeout(() => {
                messageInput.style.animation = '';
            }, 500);
            return;
        }

        try {
            // Disable form while sending with loading animation
            sendBtn.disabled = true;
            sendBtn.classList.add('loading');
            messageInput.disabled = true;

            // Add sending animation to input
            messageInput.style.transform = 'scale(0.98)';
            messageInput.style.opacity = '0.7';

            const messageData = {
                text: messageText,
                clientId: this.clientId,
                nickname: this.nickname,
                timestamp: firebase.database.ServerValue.TIMESTAMP
            };

            // Send message to Firebase
            await window.firebaseDB
                .ref(`rooms/${this.roomId}/messages`)
                .push(messageData);

            // Clear input with animation
            messageInput.style.transition = 'all 0.3s ease';
            messageInput.style.transform = 'scale(1.02)';
            setTimeout(() => {
                messageInput.value = '';
                messageInput.style.transform = 'scale(1)';
            }, 150);

            // Update room activity
            await window.firebaseDB
                .ref(`rooms/${this.roomId}`)
                .update({
                    lastActivity: firebase.database.ServerValue.TIMESTAMP,
                    messageCount: firebase.database.ServerValue.increment(1)
                });

            // Success feedback animation
            sendBtn.style.transform = 'scale(1.1) rotate(360deg)';
            setTimeout(() => {
                sendBtn.style.transform = '';
            }, 300);

        } catch (error) {
            console.error('Error sending message:', error);
            this.showNotification('Failed to send message', 'error');

            // Error animation
            sendBtn.style.animation = 'shake 0.5s ease-in-out';
            setTimeout(() => {
                sendBtn.style.animation = '';
            }, 500);
        } finally {
            // Re-enable form with smooth transition
            setTimeout(() => {
                sendBtn.disabled = false;
                sendBtn.classList.remove('loading');
                messageInput.disabled = false;
                messageInput.style.opacity = '1';
                messageInput.style.transform = 'scale(1)';
                messageInput.focus();
            }, 200);
        }
    }

    /**
     * Auto-resize textarea based on content
     */
    autoResizeTextarea(textarea) {
        textarea.style.height = 'auto';
        const newHeight = Math.min(textarea.scrollHeight, 200); // Max 200px
        textarea.style.height = newHeight + 'px';
    }

    /**
     * Handle typing indicators
     */
    handleTyping() {
        const now = Date.now();
        this.lastTypingTime = now;

        // Clear existing timeout
        if (this.typingTimeout) {
            clearTimeout(this.typingTimeout);
        }

        // Set typing indicator to disappear after 2 seconds
        this.typingTimeout = setTimeout(() => {
            if (Date.now() - this.lastTypingTime >= 2000) {
                // User stopped typing
                this.hideTypingIndicator();
            }
        }, 2000);
    }

    /**
     * Share room ID to clipboard
     */
    async shareRoom() {
        try {
            await navigator.clipboard.writeText(this.roomId);
            this.showNotification('Room ID copied to clipboard!');
        } catch (error) {
            console.error('Error copying to clipboard:', error);
            // Fallback: show room ID in alert
            prompt('Share this room ID:', this.roomId);
        }
    }

    /**
     * Confirm room deletion with user
     */
    confirmDeleteRoom() {
        // Create confirmation dialog
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content">
                <h3>🗑️ Delete Room</h3>
                <p>Are you sure you want to delete this room?</p>
                <p><strong>This action cannot be undone!</strong></p>
                <p>All messages and data will be permanently lost.</p>
                <div class="modal-buttons">
                    <button class="btn-cancel">Cancel</button>
                    <button class="btn-delete">Delete Room</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Add click handlers
        modal.querySelector('.btn-cancel').addEventListener('click', () => {
            document.body.removeChild(modal);
        });

        modal.querySelector('.btn-delete').addEventListener('click', () => {
            document.body.removeChild(modal);
            this.deleteRoom();
        });

        // Close on overlay click
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                document.body.removeChild(modal);
            }
        });
    }

    /**
     * Delete the current room
     */
    async deleteRoom() {
        try {
            // Double-check permissions before deletion
            const roomRef = window.firebaseDB.ref(`rooms/${this.roomId}`);
            const snapshot = await roomRef.once('value');

            if (!snapshot.exists()) {
                this.showNotification('Room not found! ❌');
                return;
            }

            const roomData = snapshot.val();
            const sessionCreatorId = sessionStorage.getItem(`room_${this.roomId}_creator`);

            if (roomData.createdBy !== this.clientId && roomData.createdBy !== sessionCreatorId) {
                this.showNotification('Access denied! Only the room creator can delete this room. 🚫');
                return;
            }

            this.showNotification('Deleting room... 🗑️');

            // Delete all room data
            await window.firebaseDB.ref(`rooms/${this.roomId}`).remove();

            this.showNotification('Room deleted successfully! Redirecting... ✅');

            // Clean up session storage
            sessionStorage.removeItem(`room_${this.roomId}_creator`);

            // Redirect to homepage after 2 seconds
            setTimeout(() => {
                window.location.href = '/';
            }, 2000);

        } catch (error) {
            console.error('Error deleting room:', error);
            this.showNotification('Failed to delete room. Please try again. ❌');
        }
    }

    /**
     * Show delete button for room creator
     */
    showDeleteButton() {
        const deleteBtn = document.getElementById('deleteRoomBtn');
        console.log('showDeleteButton called - deleteBtn element found:', !!deleteBtn);
        if (deleteBtn) {
            deleteBtn.style.display = 'inline-block';
            deleteBtn.style.visibility = 'visible';
            deleteBtn.style.opacity = '1';
            // Force override any CSS hiding it
            deleteBtn.style.setProperty('display', 'inline-block', 'important');
            console.log('Delete button style set to inline-block');
            console.log('Delete button computed style:', window.getComputedStyle(deleteBtn).display);
        } else {
            console.error('Delete button element #deleteRoomBtn not found in DOM!');
        }
    }

    /**
     * Remove expired messages
     */
    removeExpiredMessage(messageId) {
        // Remove from database
        window.firebaseDB
            .ref(`rooms/${this.roomId}/messages/${messageId}`)
            .remove();

        // Remove from UI
        const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
        if (messageElement) {
            messageElement.remove();
        }
    }

    /**
     * Schedule automatic message removal after 24 hours
     */
    scheduleMessageRemoval(messageId, timestamp) {
        const twentyFourHours = 24 * 60 * 60 * 1000;
        const removeTime = timestamp + twentyFourHours - Date.now();

        if (removeTime > 0) {
            setTimeout(() => {
                this.removeExpiredMessage(messageId);
            }, removeTime);
        }
    }

    /**
     * Show notification to user
     */
    showNotification(text, type = 'success') {
        const notification = document.getElementById('notification');
        const notificationText = document.getElementById('notificationText');

        notificationText.textContent = text;
        notification.style.display = 'block';
        notification.className = `notification ${type}`;

        // Add entrance animation
        notification.style.transform = 'translateX(120%) scale(0.8)';
        notification.style.opacity = '0';

        setTimeout(() => {
            notification.style.transition = 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
            notification.style.transform = 'translateX(0) scale(1)';
            notification.style.opacity = '1';
        }, 10);

        // Exit animation
        setTimeout(() => {
            notification.style.transform = 'translateX(120%) scale(0.8)';
            notification.style.opacity = '0';
            setTimeout(() => {
                notification.style.display = 'none';
            }, 500);
        }, 2500);
    }

    /**
     * Add ripple effect to message bubbles
     */
    addRippleEffect(element) {
        const ripple = document.createElement('div');
        ripple.style.position = 'absolute';
        ripple.style.borderRadius = '50%';
        ripple.style.background = 'rgba(255, 255, 255, 0.6)';
        ripple.style.transform = 'scale(0)';
        ripple.style.animation = 'ripple 0.6s linear';
        ripple.style.left = '50%';
        ripple.style.top = '50%';
        ripple.style.width = '20px';
        ripple.style.height = '20px';
        ripple.style.marginLeft = '-10px';
        ripple.style.marginTop = '-10px';
        ripple.style.pointerEvents = 'none';

        element.style.position = 'relative';
        element.style.overflow = 'hidden';
        element.appendChild(ripple);

        setTimeout(() => {
            ripple.remove();
        }, 600);
    }

    /**
     * Update connection status UI with smooth transitions
     */
    updateConnectionStatus(connected) {
        const statusElement = document.getElementById('connectionStatus');
        const statusText = statusElement.querySelector('.status-text');

        // Add transition effect
        statusElement.style.transition = 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)';

        if (connected) {
            statusElement.className = 'connection-status connected';
            statusText.textContent = 'Connected';
            statusElement.style.transform = 'scale(1)';
        } else {
            statusElement.className = 'connection-status disconnected';
            statusText.textContent = 'Disconnected';
            // Subtle shake animation for disconnection
            statusElement.style.animation = 'shake 0.5s ease-in-out';
            setTimeout(() => {
                statusElement.style.animation = '';
            }, 500);
        }
    }

    /**
     * Hide welcome message
     */
    hideWelcomeMessage() {
        setTimeout(() => {
            const welcomeMessage = document.querySelector('.welcome-message');
            if (welcomeMessage && document.querySelectorAll('.message').length > 0) {
                welcomeMessage.remove();
            }
        }, 1000);
    }

    /**
     * Hide typing indicator
     */
    hideTypingIndicator() {
        const indicator = document.getElementById('typingIndicator');
        indicator.style.display = 'none';
    }

    /**
     * Scroll chat to bottom
     */
    scrollToBottom() {
        const messagesArea = document.getElementById('messagesArea');
        messagesArea.scrollTop = messagesArea.scrollHeight;
    }

    /**
     * Escape HTML to prevent XSS
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Initialize theme system
     */
    initTheme() {
        const savedTheme = localStorage.getItem('zaproom-theme') || 'light';
        this.setTheme(savedTheme);

        // Theme toggle event
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }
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
     * Cleanup when leaving the page
     */
    cleanup() {
        if (this.presenceRef) {
            this.presenceRef.remove();
        }

        if (this.messagesRef) {
            this.messagesRef.off();
        }

        if (this.pinnedRef) {
            this.pinnedRef.off();
        }
    }
}

// Global functions for UI interactions
window.copyCode = async function (codeId) {
    try {
        const codeElement = document.getElementById(codeId);
        const code = codeElement.textContent;
        await navigator.clipboard.writeText(code);

        // Show feedback
        const copyBtn = codeElement.parentElement.querySelector('.copy-code-btn');
        const originalText = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        copyBtn.classList.add('copied');

        setTimeout(() => {
            copyBtn.textContent = originalText;
            copyBtn.classList.remove('copied');
        }, 2000);

    } catch (error) {
        console.error('Failed to copy code:', error);
        // Fallback: select the text
        const codeElement = document.getElementById(codeId);
        const range = document.createRange();
        range.selectNode(codeElement);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
    }
};

// Initialize the chat when DOM and Firebase are ready
document.addEventListener('DOMContentLoaded', () => {
    // Wait for Firebase to be available
    const initChat = () => {
        if (window.firebaseDB) {
            window.zaproomChat = new ZaproomChat();
        } else {
            setTimeout(initChat, 100);
        }
    };

    initChat();
});

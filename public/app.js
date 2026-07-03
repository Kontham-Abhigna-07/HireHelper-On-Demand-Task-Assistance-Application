// App Controller for HireHelper Full-Stack Secure Version

document.addEventListener('DOMContentLoaded', () => {
    // Global App State
    let currentUser = null;
    let token = null;
    let pendingOtpUserId = null;
    let currentCategoryFilter = 'all';
    let currentSearchQuery = '';
    let uploadedTaskImageBase64 = null;
    let uploadedProfileImageBase64 = null;

    // Server API Base URL
    const API_BASE = window.location.origin;

    // =======================================================
    //                  TOAST ALERTS SYSTEM
    // =======================================================
    function showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        let iconName = 'info';
        if (type === 'success') iconName = 'check-circle';
        if (type === 'error') iconName = 'alert-circle';
        
        toast.innerHTML = `
            <i class="toast-icon" data-lucide="${iconName}"></i>
            <span class="toast-message">${message}</span>
        `;
        
        container.appendChild(toast);
        lucide.createIcons();
        
        // Trigger transition
        setTimeout(() => toast.classList.add('show'), 50);
        
        // Remove after 4 seconds
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    // Helper to format Date strings to readable formats
    function formatDateTime(dateTimeStr) {
        if (!dateTimeStr) return '';
        const date = new Date(dateTimeStr);
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        }) + ' • ' + date.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    // =======================================================
    //                   SECURE API FETCH WRAPPER
    // =======================================================
    async function apiCall(endpoint, method = 'GET', body = null) {
        // Retrieve token from either sessionStorage or localStorage
        token = sessionStorage.getItem('hh_token') || localStorage.getItem('hh_token');
        
        const headers = {
            'Content-Type': 'application/json'
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const config = {
            method,
            headers
        };

        if (body && (method === 'POST' || method === 'PUT')) {
            config.body = JSON.stringify(body);
        }

        try {
            const response = await fetch(`${API_BASE}${endpoint}`, config);
            
            // Handle Unauthorized status (token expired or invalid)
            if (response.status === 401) {
                sessionStorage.removeItem('hh_token');
                sessionStorage.removeItem('hh_user');
                localStorage.removeItem('hh_token');
                localStorage.removeItem('hh_user');
                currentUser = null;
                token = null;
                
                showToast("Your session has expired. Please log in again.", "error");
                window.location.hash = '#login';
                checkAuthAndRoute();
                return { success: false, unauthorized: true };
            }

            const data = await response.json();
            return data;
        } catch (err) {
            console.error(`API Error on ${endpoint}:`, err);
            return { success: false, message: "Server connection failed." };
        }
    }

    // =======================================================
    //                   ROUTING & VIEW ENGINE
    // =======================================================
    function checkAuthAndRoute() {
        // Look up token & user profile
        token = sessionStorage.getItem('hh_token') || localStorage.getItem('hh_token');
        const userStr = sessionStorage.getItem('hh_user') || localStorage.getItem('hh_user');
        currentUser = userStr ? JSON.parse(userStr) : null;

        const hash = window.location.hash || '#feed';
        
        if (!token || !currentUser) {
            // User is NOT logged in or authenticated
            document.getElementById('dashboard-wrapper').style.display = 'none';
            document.getElementById('auth-wrapper').style.display = 'flex';
            
            if (hash === '#register') {
                showAuthCard('card-register');
            } else if (hash === '#otp') {
                if (!pendingOtpUserId) {
                    window.location.hash = '#login';
                } else {
                    showAuthCard('card-otp');
                }
            } else if (hash === '#forgot') {
                showAuthCard('card-forgot');
            } else if (hash === '#reset') {
                showAuthCard('card-reset');
            } else {
                window.location.hash = '#login';
                showAuthCard('card-login');
            }
        } else {
            // User IS logged in
            document.getElementById('auth-wrapper').style.display = 'none';
            document.getElementById('dashboard-wrapper').style.display = 'flex';
            
            // Sync sidebar details
            updateSidebarProfile();
            renderNotifications();
            updateUnreadRequestBadge();

            // Toggle dashboard view panels
            const targetView = hash.replace('#', '');
            const allowedViews = ['feed', 'my-tasks', 'requests', 'my-requests', 'add-task', 'settings'];
            
            if (allowedViews.includes(targetView)) {
                showDashboardView(targetView);
            } else {
                window.location.hash = '#feed';
                showDashboardView('feed');
            }
        }
        lucide.createIcons();
    }

    function showAuthCard(cardId) {
        ['card-login', 'card-register', 'card-otp', 'card-forgot', 'card-reset'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = (id === cardId) ? 'block' : 'none';
        });
    }

    function showDashboardView(viewId) {
        // Toggle view sections
        document.querySelectorAll('.view-panel').forEach(panel => {
            panel.style.display = panel.id === `view-${viewId}` ? 'block' : 'none';
        });

        // Set sidebar link active states
        document.querySelectorAll('.nav-link').forEach(link => {
            if (link.getAttribute('data-view') === viewId) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });

        // Close sidebar on mobile after selecting a view
        document.getElementById('dashboard-sidebar').classList.remove('open');

        // Render target view data
        if (viewId === 'feed') {
            renderFeed(currentCategoryFilter, currentSearchQuery);
        } else if (viewId === 'my-tasks') {
            renderMyTasks();
        } else if (viewId === 'requests') {
            renderRequests();
            // Mark notifications as read when opening requests page
            apiCall('/api/notifications/read', 'POST').then(res => {
                if (res.success) renderNotifications();
            });
        } else if (viewId === 'my-requests') {
            renderMyRequests();
        } else if (viewId === 'settings') {
            loadSettingsProfile();
        }
    }

    window.addEventListener('hashchange', checkAuthAndRoute);

    // =======================================================
    //               VIEW CONTENT RENDERING PIPELINES
    // =======================================================

    // Update Profile details in Sidebar
    function updateSidebarProfile() {
        if (!currentUser) return;
        document.getElementById('sidebar-user-avatar').src = currentUser.profile_picture || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80';
        document.getElementById('sidebar-user-name').textContent = `${currentUser.first_name} ${currentUser.last_name}`;
        document.getElementById('sidebar-user-email').textContent = currentUser.email_id;
    }

    // Render Notifications Dropdown list
    async function renderNotifications() {
        if (!currentUser) return;
        const list = document.getElementById('list-notifications');
        const unreadDot = document.getElementById('unread-notif-dot');
        
        const res = await apiCall('/api/notifications');
        if (!res.success) return;

        const notifs = res.notifications || [];
        const unreadNotifs = notifs.filter(n => !n.is_read);

        // Update indicator dot
        if (unreadNotifs.length > 0) {
            unreadDot.style.display = 'block';
        } else {
            unreadDot.style.display = 'none';
        }

        if (notifs.length === 0) {
            list.innerHTML = `<div class="notif-empty">No new notifications</div>`;
            return;
        }

        list.innerHTML = notifs.map(n => `
            <div class="notif-item ${n.is_read ? '' : 'unread'}">
                ${n.body}
                <span class="notif-item-time">${formatDateTime(n.created_at)}</span>
            </div>
        `).join('');
    }

    // Update sidebar requests alert badge count
    async function updateUnreadRequestBadge() {
        if (!currentUser) return;
        const res = await apiCall('/api/requests/incoming');
        if (!res.success) return;

        const requests = res.requests || [];
        const pendingCount = requests.filter(r => r.status === 'pending').length;
        const badge = document.getElementById('badge-incoming-requests');

        if (pendingCount > 0) {
            badge.textContent = pendingCount;
            badge.style.display = 'inline-block';
        } else {
            badge.style.display = 'none';
        }
    }

    // RENDER FEED VIEW
    async function renderFeed(category = 'all', query = '') {
        const grid = document.getElementById('feed-tasks-grid');
        
        const resTasks = await apiCall('/api/tasks/feed');
        const resSent = await apiCall('/api/requests/sent');
        
        if (!resTasks.success || !resSent.success) return;

        let tasks = resTasks.tasks || [];
        const sentRequests = resSent.requests || [];

        // Apply Category Filter
        if (category !== 'all') {
            tasks = tasks.filter(t => t.category === category);
        }

        // Apply Search Query Filter
        if (query.trim() !== '') {
            const q = query.toLowerCase();
            tasks = tasks.filter(t => 
                t.title.toLowerCase().includes(q) || 
                t.description.toLowerCase().includes(q) ||
                t.location.toLowerCase().includes(q)
            );
        }

        if (tasks.length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon"><i data-lucide="search"></i></div>
                    <h3>No tasks found</h3>
                    <p>Try clearing your search or filtering by another category.</p>
                </div>
            `;
            lucide.createIcons();
            return;
        }

        grid.innerHTML = tasks.map(t => {
            const hasRequested = sentRequests.find(r => r.task_id === t.id);
            const requestButtonHtml = hasRequested 
                ? `<button class="btn-request-sent" disabled>Request Sent</button>`
                : `<button class="btn-request" data-task-id="${t.id}" data-task-title="${t.title}" data-task-loc="${t.location}">Request to Help</button>`;

            return `
                <div class="task-card">
                    <div class="task-img-container">
                        <img class="task-img" src="${t.picture}" alt="${t.title}">
                        <span class="task-category-tag badge badge-${t.category}">${t.category}</span>
                        <span class="task-date-tag">${formatDateTime(t.start_time).split(' • ')[0]}</span>
                    </div>
                    <div class="task-card-body">
                        <h3 class="task-card-title">${t.title}</h3>
                        <p class="task-card-desc">${t.description}</p>
                        
                        <div class="task-details-list">
                            <div class="task-detail-item">
                                <i data-lucide="map-pin" style="width: 14px; height: 14px;"></i>
                                <span>${t.location}</span>
                            </div>
                            <div class="task-detail-item">
                                <i data-lucide="calendar" style="width: 14px; height: 14px;"></i>
                                <span>Start: ${formatDateTime(t.start_time)}</span>
                            </div>
                            ${t.end_time ? `
                            <div class="task-detail-item">
                                <i data-lucide="clock" style="width: 14px; height: 14px;"></i>
                                <span>End: ${formatDateTime(t.end_time)}</span>
                            </div>
                            ` : ''}
                        </div>

                        <div class="task-card-footer">
                            <div class="task-creator">
                                <img class="creator-img" src="${t.creator.profile_picture || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80'}" alt="Creator">
                                <span class="creator-name">${t.creator.name}</span>
                            </div>
                            ${requestButtonHtml}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        // Bind Request Buttons
        grid.querySelectorAll('.btn-request').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const taskId = e.target.getAttribute('data-task-id');
                const taskTitle = e.target.getAttribute('data-task-title');
                const taskLoc = e.target.getAttribute('data-task-loc');
                
                openRequestModal(taskId, taskTitle, taskLoc);
            });
        });

        lucide.createIcons();
    }

    // RENDER MY TASKS VIEW
    async function renderMyTasks() {
        const grid = document.getElementById('my-tasks-grid');
        
        const res = await apiCall('/api/tasks/my');
        if (!res.success) return;
        
        const tasks = res.tasks || [];

        if (tasks.length === 0) {
            grid.innerHTML = `
                <div class="empty-state" style="grid-column: 1/-1;">
                    <div class="empty-state-icon"><i data-lucide="briefcase"></i></div>
                    <h3>No tasks posted yet</h3>
                    <p>Create your first task request and get assistance from your neighbors.</p>
                    <a href="#add-task" class="btn-primary">Post a Task</a>
                </div>
            `;
            lucide.createIcons();
            return;
        }

        grid.innerHTML = tasks.map(t => `
            <div class="task-card">
                <div class="task-img-container">
                    <img class="task-img" src="${t.picture}" alt="${t.title}">
                    <span class="task-category-tag badge badge-${t.category}">${t.category}</span>
                    <span class="task-date-tag status-badge status-${t.status}">${t.status}</span>
                </div>
                <div class="task-card-body">
                    <h3 class="task-card-title">${t.title}</h3>
                    <p class="task-card-desc">${t.description}</p>
                    
                    <div class="task-details-list">
                        <div class="task-detail-item">
                            <i data-lucide="map-pin" style="width: 14px; height: 14px;"></i>
                            <span>${t.location}</span>
                        </div>
                        <div class="task-detail-item">
                            <i data-lucide="calendar" style="width: 14px; height: 14px;"></i>
                            <span>Start: ${formatDateTime(t.start_time)}</span>
                        </div>
                        ${t.end_time ? `
                        <div class="task-detail-item">
                            <i data-lucide="clock" style="width: 14px; height: 14px;"></i>
                            <span>End: ${formatDateTime(t.end_time)}</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `).join('');
        lucide.createIcons();
    }

    // RENDER INCOMING REQUESTS VIEW
    async function renderRequests() {
        const container = document.getElementById('incoming-requests-list');
        
        const res = await apiCall('/api/requests/incoming');
        if (!res.success) return;

        const requests = res.requests || [];

        if (requests.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon"><i data-lucide="user-check"></i></div>
                    <h3>No incoming requests</h3>
                    <p>When users request to help with your tasks, they will appear here.</p>
                </div>
            `;
            lucide.createIcons();
            return;
        }

        container.innerHTML = requests.map(r => {
            const ratingStars = `<i data-lucide="star" style="width: 12px; height: 12px; fill: currentColor;"></i> 4.8 <span class="rating-reviews">(18 reviews)</span>`;
            
            const actionHtml = r.status === 'pending'
                ? `
                    <div class="request-actions">
                        <button class="btn-success btn-accept-request" data-req-id="${r.id}">Accept</button>
                        <button class="btn-danger btn-decline-request" data-req-id="${r.id}">Decline</button>
                    </div>
                  `
                : `<span class="badge req-status-${r.status}">${r.status}</span>`;

            return `
                <div class="request-card">
                    <div class="request-card-header">
                        <div class="requester-profile">
                            <img class="requester-img" src="${r.requester.profile_picture || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80'}" alt="Requester">
                            <div class="requester-meta">
                                <h3>${r.requester.name}</h3>
                                <div class="requester-rating">
                                    ${ratingStars}
                                </div>
                            </div>
                        </div>
                        ${actionHtml}
                    </div>
                    
                    <div class="request-message-box">
                        ${r.message}
                    </div>
                    
                    <div class="request-task-context">
                        <div>
                            Requesting for: <span class="request-task-link">${r.task.title}</span>
                        </div>
                        <div>
                            <i data-lucide="calendar" style="width: 12px; height: 12px; vertical-align: middle;"></i> Scheduled: ${formatDateTime(r.task.start_time)}
                        </div>
                        ${r.status === 'accepted' ? `<div><i data-lucide="phone" style="width: 12px; height: 12px; vertical-align: middle;"></i> Contact: ${r.requester.phone_number || 'N/A'}</div>` : ''}
                    </div>
                </div>
            `;
        }).join('');

        // Bind Accept / Decline handlers
        container.querySelectorAll('.btn-accept-request').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const reqId = e.target.getAttribute('data-req-id');
                const actionRes = await apiCall('/api/requests/status', 'POST', { request_id: reqId, status: 'accepted' });
                if (actionRes.success) {
                    showToast("Help request accepted!", "success");
                    renderRequests();
                    updateUnreadRequestBadge();
                } else {
                    showToast(actionRes.message, "error");
                }
            });
        });

        container.querySelectorAll('.btn-decline-request').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const reqId = e.target.getAttribute('data-req-id');
                const actionRes = await apiCall('/api/requests/status', 'POST', { request_id: reqId, status: 'rejected' });
                if (actionRes.success) {
                    showToast("Help request declined.", "info");
                    renderRequests();
                    updateUnreadRequestBadge();
                } else {
                    showToast(actionRes.message, "error");
                }
            });
        });

        lucide.createIcons();
    }

    // RENDER MY REQUESTS (SENT) VIEW
    async function renderMyRequests() {
        const container = document.getElementById('sent-requests-list');
        
        const res = await apiCall('/api/requests/sent');
        if (!res.success) return;

        const requests = res.requests || [];

        if (requests.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon"><i data-lucide="send"></i></div>
                    <h3>No requests sent</h3>
                    <p>Browse tasks on the Feed to offer help and assist others.</p>
                    <a href="#feed" class="btn-primary" style="margin-top: 1rem;">View Feed</a>
                </div>
            `;
            lucide.createIcons();
            return;
        }

        container.innerHTML = requests.map(r => `
            <div class="my-request-card">
                <img class="my-request-img" src="${r.task.picture}" alt="${r.task.title}">
                <div class="my-request-body">
                    <div class="my-request-header">
                        <h3 class="my-request-title">${r.task.title}</h3>
                        <span class="badge req-status-${r.status}">${r.status}</span>
                    </div>
                    
                    <p style="font-size: 0.8rem; color: var(--text-muted);">Posted by: <strong>${r.task.creator_name}</strong></p>
                    
                    <div class="my-request-message">
                        <strong>Your message:</strong><br>
                        ${r.message}
                    </div>
                    
                    <div class="my-request-footer">
                        <span><i data-lucide="map-pin" style="width: 12px; height: 12px; vertical-align: middle;"></i> ${r.task.location}</span>
                        <span><i data-lucide="calendar" style="width: 12px; height: 12px; vertical-align: middle;"></i> ${formatDateTime(r.task.start_time)}</span>
                    </div>
                </div>
            </div>
        `).join('');
        lucide.createIcons();
    }

    // LOAD PROFILE INFO INTO SETTINGS
    function loadSettingsProfile() {
        if (!currentUser) return;
        
        // Profile picture
        document.getElementById('settings-pfp-preview').src = currentUser.profile_picture || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80';
        
        // Details
        document.getElementById('settings-firstname').value = currentUser.first_name || '';
        document.getElementById('settings-lastname').value = currentUser.last_name || '';
        document.getElementById('settings-email').value = currentUser.email_id || '';
        document.getElementById('settings-phone').value = currentUser.phone_number || '';
        document.getElementById('settings-bio').value = currentUser.bio || '';
        
        // Reset password fields
        document.getElementById('pwd-current').value = '';
        document.getElementById('pwd-new').value = '';
        document.getElementById('pwd-confirm').value = '';
        
        uploadedProfileImageBase64 = null;
    }


    // =======================================================
    //                FORM HANDLING & ACTION HANDLERS
    // =======================================================

    // LOGIN ACTION
    document.getElementById('form-login').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        const remember = document.getElementById('login-remember').checked;

        const res = await apiCall('/api/auth/login', 'POST', { email, password });
        if (res.success) {
            if (res.needsVerification) {
                pendingOtpUserId = res.userId;
                window.location.hash = '#otp';
                if (res._fallback_otp) {
                    document.getElementById('fallback-otp-code').textContent = res._fallback_otp;
                    document.getElementById('fallback-otp-box').style.display = 'block';
                } else {
                    document.getElementById('fallback-otp-box').style.display = 'none';
                }
                showToast(res.message || 'OTP sent to your email. Please verify.', 'info');
            } else {
                // Save session details based on "Remember Me"
                if (remember) {
                    localStorage.setItem('hh_token', res.token);
                    localStorage.setItem('hh_user', JSON.stringify(res.user));
                } else {
                    sessionStorage.setItem('hh_token', res.token);
                    sessionStorage.setItem('hh_user', JSON.stringify(res.user));
                }
                
                showToast("Logged in successfully!", "success");
                checkAuthAndRoute();
                window.location.hash = '#feed';
            }
        } else {
            showToast(res.message, "error");
        }
    });

    // REGISTER ACTION
    document.getElementById('form-register').addEventListener('submit', async (e) => {
        e.preventDefault();
        const first_name = document.getElementById('reg-firstname').value;
        const last_name = document.getElementById('reg-lastname').value;
        const email_id = document.getElementById('reg-email').value;
        const phone_number = document.getElementById('reg-phone').value;
        const password = document.getElementById('reg-password').value;

        const res = await apiCall('/api/auth/register', 'POST', { first_name, last_name, email_id, phone_number, password });
        if (res.success) {
            pendingOtpUserId = res.userId;
            window.location.hash = '#otp';
            document.getElementById('otp-message-text').textContent = `A 6-digit verification code has been sent to ${email_id}. Please check your inbox.`;
            if (res._fallback_otp) {
                document.getElementById('fallback-otp-code').textContent = res._fallback_otp;
                document.getElementById('fallback-otp-box').style.display = 'block';
            } else {
                document.getElementById('fallback-otp-box').style.display = 'none';
            }
            showToast(res.message || 'Verification code sent! Check your email inbox.', 'success');
        } else {
            showToast(res.message, 'error');
        }
    });

    // OTP FORM VERIFICATION
    const otpInputs = document.querySelectorAll('.otp-input');
    
    // Auto-focus move logic for OTP inputs
    otpInputs.forEach((input, index) => {
        input.addEventListener('keyup', (e) => {
            if (e.target.value.length === 1 && index < otpInputs.length - 1) {
                otpInputs[index + 1].focus();
            }
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && e.target.value.length === 0 && index > 0) {
                otpInputs[index - 1].focus();
            }
        });
    });

    document.getElementById('form-otp').addEventListener('submit', async (e) => {
        e.preventDefault();
        let code = '';
        otpInputs.forEach(input => code += input.value);

        if (code.length < 6) {
            showToast("Please enter all 6 digits.", "error");
            return;
        }

        const res = await apiCall('/api/auth/verify-otp', 'POST', { userId: pendingOtpUserId, code });
        if (res.success) {
            showToast("Email verified and account activated successfully!", "success");
            pendingOtpUserId = null;
            
            // Clear inputs
            otpInputs.forEach(i => i.value = '');

            // Log user in automatically after verifying
            // Defaulting to sessionStorage since "Remember Me" wasn't explicitly checked on register
            sessionStorage.setItem('hh_token', res.token);
            sessionStorage.setItem('hh_user', JSON.stringify(res.user));

            checkAuthAndRoute();
            window.location.hash = '#feed';
        } else {
            showToast(res.message, "error");
        }
    });

    // RESEND OTP ACTION
    document.getElementById('btn-resend-otp').addEventListener('click', async (e) => {
        e.preventDefault();
        if (!pendingOtpUserId) return;
        
        const res = await apiCall('/api/auth/resend-otp', 'POST', { userId: pendingOtpUserId });
        if (res.success) {
            if (res._fallback_otp) {
                document.getElementById('fallback-otp-code').textContent = res._fallback_otp;
                document.getElementById('fallback-otp-box').style.display = 'block';
            } else {
                document.getElementById('fallback-otp-box').style.display = 'none';
            }
            showToast(res.message || 'A new code has been sent to your email.', 'success');
        } else {
            showToast(res.message, 'error');
        }
    });

    // FORGOT PASSWORD — Step 1: Send reset OTP
    let forgotEmail = '';
    document.getElementById('btn-forgot-pwd').addEventListener('click', (e) => {
        e.preventDefault();
        window.location.hash = '#forgot';
        showAuthCard('card-forgot');
    });

    document.getElementById('forgot-back-login').addEventListener('click', (e) => {
        e.preventDefault();
        window.location.hash = '#login';
        showAuthCard('card-login');
    });

    document.getElementById('form-forgot').addEventListener('submit', async (e) => {
        e.preventDefault();
        forgotEmail = document.getElementById('forgot-email').value.trim();
        const btn = e.target.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Sending...';

        const res = await apiCall('/api/auth/forgot-password', 'POST', { email: forgotEmail });
        btn.disabled = false;
        btn.textContent = 'Send Reset Code';

        if (res.success) {
            document.getElementById('reset-message-text').textContent =
                `A 6-digit reset code has been sent to ${forgotEmail}. Enter it below along with your new password.`;
            window.location.hash = '#reset';
            showAuthCard('card-reset');
            if (res._fallback_otp) {
                document.getElementById('fallback-reset-otp-code').textContent = res._fallback_otp;
                document.getElementById('fallback-reset-otp-box').style.display = 'block';
            } else {
                document.getElementById('fallback-reset-otp-box').style.display = 'none';
            }
            showToast(res.message || 'Reset code sent! Check your email inbox.', 'success');
        } else {
            showToast(res.message || 'Something went wrong. Please try again.', 'error');
        }
    });

    // FORGOT PASSWORD — Step 2: Verify OTP + Set new password
    const resetOtpInputs = document.querySelectorAll('.reset-otp-input');
    resetOtpInputs.forEach((input, index) => {
        input.addEventListener('keyup', (e) => {
            if (e.target.value.length === 1 && index < resetOtpInputs.length - 1) {
                resetOtpInputs[index + 1].focus();
            }
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && e.target.value.length === 0 && index > 0) {
                resetOtpInputs[index - 1].focus();
            }
        });
    });

    document.getElementById('form-reset').addEventListener('submit', async (e) => {
        e.preventDefault();
        let code = '';
        resetOtpInputs.forEach(i => code += i.value);

        if (code.length < 6) {
            showToast('Please enter all 6 digits of the reset code.', 'error');
            return;
        }

        const newPassword = document.getElementById('reset-new-password').value;
        const confirmPassword = document.getElementById('reset-confirm-password').value;

        if (newPassword !== confirmPassword) {
            showToast('Passwords do not match. Please try again.', 'error');
            return;
        }

        if (newPassword.length < 6) {
            showToast('Password must be at least 6 characters.', 'error');
            return;
        }

        const btn = e.target.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Resetting...';

        const res = await apiCall('/api/auth/reset-password', 'POST', {
            email: forgotEmail,
            code,
            newPassword
        });

        btn.disabled = false;
        btn.textContent = 'Reset Password';

        if (res.success) {
            showToast('Password reset successfully! Please log in with your new password.', 'success');
            resetOtpInputs.forEach(i => i.value = '');
            document.getElementById('reset-new-password').value = '';
            document.getElementById('reset-confirm-password').value = '';
            forgotEmail = '';
            window.location.hash = '#login';
            showAuthCard('card-login');
        } else {
            showToast(res.message, 'error');
        }
    });

    // Resend reset OTP
    document.getElementById('btn-resend-reset-otp').addEventListener('click', async (e) => {
        e.preventDefault();
        if (!forgotEmail) {
            showToast('Please go back and enter your email first.', 'error');
            return;
        }
        const res = await apiCall('/api/auth/forgot-password', 'POST', { email: forgotEmail });
        if (res.success) {
            if (res._fallback_otp) {
                document.getElementById('fallback-reset-otp-code').textContent = res._fallback_otp;
                document.getElementById('fallback-reset-otp-box').style.display = 'block';
            } else {
                document.getElementById('fallback-reset-otp-box').style.display = 'none';
            }
            showToast(res.message || 'A new reset code has been sent to your email.', 'success');
        } else {
            showToast(res.message || 'Failed to resend. Please try again.', 'error');
        }
    });

    // LOGOUT ACTION
    document.getElementById('btn-logout-action').addEventListener('click', () => {
        // Clear all token and session data
        sessionStorage.removeItem('hh_token');
        sessionStorage.removeItem('hh_user');
        localStorage.removeItem('hh_token');
        localStorage.removeItem('hh_user');
        
        currentUser = null;
        token = null;
        
        showToast("Logged out successfully.", "info");
        window.location.hash = '#login';
        checkAuthAndRoute();
    });

    // CREATE TASK ACTION
    // Image selection handler
    document.getElementById('task-pic-input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                uploadedTaskImageBase64 = event.target.result;
                document.getElementById('task-img-preview').src = uploadedTaskImageBase64;
                document.getElementById('task-img-preview').style.display = 'block';
                document.getElementById('uploader-prompt-content').style.display = 'none';
            };
            reader.readAsDataURL(file);
        }
    });

    // Cancel posting task
    document.getElementById('btn-add-task-cancel').addEventListener('click', () => {
        resetAddTaskForm();
        window.location.hash = '#my-tasks';
    });

    function resetAddTaskForm() {
        document.getElementById('form-create-task').reset();
        document.getElementById('task-img-preview').src = '';
        document.getElementById('task-img-preview').style.display = 'none';
        document.getElementById('uploader-prompt-content').style.display = 'flex';
        uploadedTaskImageBase64 = null;
    }

    document.getElementById('form-create-task').addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('task-title').value;
        const description = document.getElementById('task-desc').value;
        const location = document.getElementById('task-loc').value;
        const startDate = document.getElementById('task-start-date').value;
        const startTime = document.getElementById('task-start-time').value;
        const endDate = document.getElementById('task-end-date').value;
        const endTime = document.getElementById('task-end-time').value;
        const category = document.getElementById('task-category').value;

        const start_time = `${startDate}T${startTime}`;
        const end_time = (endDate && endTime) ? `${endDate}T${endTime}` : null;

        const taskData = {
            title,
            description,
            location,
            start_time,
            end_time,
            category,
            picture: uploadedTaskImageBase64
        };

        const res = await apiCall('/api/tasks/create', 'POST', taskData);
        if (res.success) {
            showToast("Task posted successfully!", "success");
            resetAddTaskForm();
            window.location.hash = '#my-tasks';
        } else {
            showToast(res.message, "error");
        }
    });

    // SAVE PROFILE SETTINGS INFO
    // Image selection handler in Settings
    document.getElementById('settings-pfp-input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                uploadedProfileImageBase64 = event.target.result;
                document.getElementById('settings-pfp-preview').src = uploadedProfileImageBase64;
            };
            reader.readAsDataURL(file);
        }
    });

    // Remove profile picture
    document.getElementById('btn-remove-pfp').addEventListener('click', () => {
        uploadedProfileImageBase64 = "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80";
        document.getElementById('settings-pfp-preview').src = uploadedProfileImageBase64;
    });

    document.getElementById('form-settings-info').addEventListener('submit', async (e) => {
        e.preventDefault();
        const first_name = document.getElementById('settings-firstname').value;
        const last_name = document.getElementById('settings-lastname').value;
        const email_id = document.getElementById('settings-email').value;
        const phone_number = document.getElementById('settings-phone').value;
        const bio = document.getElementById('settings-bio').value;

        const updateData = {
            first_name,
            last_name,
            email_id,
            phone_number,
            bio
        };

        if (uploadedProfileImageBase64) {
            updateData.profile_picture = uploadedProfileImageBase64;
        }

        const res = await apiCall('/api/profile/update', 'POST', updateData);
        if (res.success) {
            currentUser = res.user;
            
            // Re-sync session data
            const isRemembered = localStorage.getItem('hh_token') !== null;
            if (isRemembered) {
                localStorage.setItem('hh_user', JSON.stringify(currentUser));
            } else {
                sessionStorage.setItem('hh_user', JSON.stringify(currentUser));
            }

            updateSidebarProfile();
            showToast("Profile settings updated successfully!", "success");
        } else {
            showToast(res.message, "error");
        }
    });

    // SAVE SETTINGS PASSWORD CHANGE
    document.getElementById('form-settings-pwd').addEventListener('submit', async (e) => {
        e.preventDefault();
        const oldPassword = document.getElementById('pwd-current').value;
        const newPassword = document.getElementById('pwd-new').value;
        const confirm = document.getElementById('pwd-confirm').value;

        if (newPassword !== confirm) {
            showToast("New passwords do not match.", "error");
            return;
        }

        const res = await apiCall('/api/profile/password', 'POST', { oldPassword, newPassword });
        if (res.success) {
            showToast("Password updated successfully!", "success");
            document.getElementById('form-settings-pwd').reset();
        } else {
            showToast(res.message, "error");
        }
    });


    // =======================================================
    //                MODALS & GENERAL INTERFACE INTERACTION
    // =======================================================

    // Open Request to Help Modal
    function openRequestModal(taskId, title, location) {
        document.getElementById('modal-task-id').value = taskId;
        document.getElementById('modal-task-title').textContent = title;
        document.getElementById('modal-task-location').textContent = location;
        document.getElementById('modal-request-message').value = '';
        
        document.getElementById('help-request-modal').classList.add('active');
        lucide.createIcons();
    }

    function closeRequestModal() {
        document.getElementById('help-request-modal').classList.remove('active');
    }

    document.getElementById('btn-close-modal-request').addEventListener('click', closeRequestModal);
    document.getElementById('btn-cancel-modal-request').addEventListener('click', closeRequestModal);
    
    // Submit Help Request Modal Form
    document.getElementById('form-submit-help-request').addEventListener('submit', async (e) => {
        e.preventDefault();
        const task_id = document.getElementById('modal-task-id').value;
        const message = document.getElementById('modal-request-message').value;

        const res = await apiCall('/api/requests/send', 'POST', { task_id, message });
        if (res.success) {
            showToast("Help request sent to task owner!", "success");
            closeRequestModal();
            renderFeed(currentCategoryFilter, currentSearchQuery);
        } else {
            showToast(res.message, "error");
        }
    });

    // Toggle Notifications Dropdown
    document.getElementById('btn-notif-trigger').addEventListener('click', async (e) => {
        e.stopPropagation();
        const dropdown = document.getElementById('dropdown-notifications');
        const isShown = dropdown.style.display === 'block';
        dropdown.style.display = isShown ? 'none' : 'block';
        
        if (!isShown) {
            // Dropdown is opening, mark all as read
            await apiCall('/api/notifications/read', 'POST');
            renderNotifications();
        }
    });

    // Clear notifications button
    document.getElementById('btn-clear-notif').addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await apiCall('/api/notifications/read', 'POST');
        if (res.success) {
            renderNotifications();
            showToast("All notifications marked as read.", "success");
        }
    });

    // Close notifications popover on click outside
    document.addEventListener('click', () => {
        document.getElementById('dropdown-notifications').style.display = 'none';
    });

    document.getElementById('dropdown-notifications').addEventListener('click', (e) => {
        e.stopPropagation();
    });

    // Category Filter Chips Selection
    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', (e) => {
            document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
            e.target.classList.add('active');
            
            currentCategoryFilter = e.target.getAttribute('data-category');
            renderFeed(currentCategoryFilter, currentSearchQuery);
        });
    });

    // Global Search Bar Handler
    document.getElementById('global-search').addEventListener('input', (e) => {
        currentSearchQuery = e.target.value;
        renderFeed(currentCategoryFilter, currentSearchQuery);
    });

    // Mobile Sidebar Drawer Toggle
    document.getElementById('btn-sidebar-toggle').addEventListener('click', () => {
        document.getElementById('dashboard-sidebar').classList.add('open');
    });

    // Close mobile sidebar when clicking outside the menu
    document.addEventListener('click', (e) => {
        const sidebar = document.getElementById('dashboard-sidebar');
        const toggleBtn = document.getElementById('btn-sidebar-toggle');
        
        if (sidebar && !sidebar.contains(e.target) && toggleBtn && !toggleBtn.contains(e.target)) {
            sidebar.classList.remove('open');
        }
    });

    // Settings View Account Action Handlers
    document.getElementById('btn-settings-logout').addEventListener('click', () => {
        document.getElementById('btn-logout-action').click(); // Reuse existing sidebar logout handler
    });

    // Initialize application routing
    checkAuthAndRoute();
});

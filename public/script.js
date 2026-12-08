
const API_URL = '/api';

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

async function loadPrivateImage(image, url) {
  try {
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${authState.token}` }
    });
    if (!response.ok) throw new Error('Unable to load private image');
    const objectUrl = URL.createObjectURL(await response.blob());
    image.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });
    image.addEventListener('error', () => URL.revokeObjectURL(objectUrl), { once: true });
    image.src = objectUrl;
  } catch (error) {
    console.error('Error loading private image:', error);
    handleTitleImageError(image);
  }
}
let authState = {
  isSignUp: false,
  currentUser: null,
  token: null,
  isLoggedIn: false
};

let loadedUploads = [];
let activeDetailUploadId = null;
let activeDetailUploadStatus = null;
let detailModalReturnFocus = null;
let reportModalReturnFocus = null;
let activeReportTarget = null;
let uploadPendingDelete = null;
let bookmarkViewActive = false;
let currentSearchQuery = '';
let searchHideTimeout = null;
let homeFeaturedUploads = [];
let homeFeaturedUploadId = null;
let homeFeaturedRotationTimer = null;
let homeFeaturedRotationPaused = false;
let browseCarouselAutoplayTimer = null;
let notificationTimeout = null;
const BOOKMARKS_KEY = 'comicary_bookmarks';
const SIGN_OUT_NOTIFICATION_KEY = 'comicary_sign_out_notification';
document.addEventListener('DOMContentLoaded', function() {
  discourageContentCopying();
  loadUserSession();
  setupEventListeners();
  initializeApp();
  if (sessionStorage.getItem(SIGN_OUT_NOTIFICATION_KEY) === 'true') {
    sessionStorage.removeItem(SIGN_OUT_NOTIFICATION_KEY);
    showNotification('You have been signed out.', 'success', 'Sign out successful');
  }
});

function discourageContentCopying() {
  document.addEventListener('keydown', function(event) {
    const key = event.key.toLowerCase();
    const modifierPressed = event.ctrlKey || event.metaKey;
    const devtoolsShortcut = modifierPressed && event.shiftKey && ['i', 'j', 'c'].includes(key);
    const pageShortcut = modifierPressed && ['s', 'u'].includes(key);

    if (key === 'f12' || devtoolsShortcut || pageShortcut) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener('contextmenu', function(event) {
    if (event.target.closest('img')) {
      event.preventDefault();
    }
  }, true);

  document.addEventListener('dragstart', function(event) {
    if (event.target.closest('img')) {
      event.preventDefault();
    }
  }, true);
}

function loadUserSession() {
  const savedToken = localStorage.getItem('authToken');
  const savedUser = localStorage.getItem('currentUser');
  
  if (savedToken && savedUser) {
    authState.token = savedToken;
    authState.currentUser = JSON.parse(savedUser);
    authState.isLoggedIn = true;
    updateUIForLoggedInUser(authState.currentUser.username);
    console.log(`Welcome back, ${authState.currentUser.username}!`);
  } else {
    updateUIForLoggedOutUser();
  }
}

function saveUserSession(token, user) {
  localStorage.setItem('authToken', token);
  localStorage.setItem('currentUser', JSON.stringify(user));
  authState.token = token;
  authState.currentUser = user;
  authState.isLoggedIn = true;
}

function logoutUser() {
  localStorage.removeItem('authToken');
  localStorage.removeItem('currentUser');
  authState.isLoggedIn = false;
  authState.currentUser = null;
  authState.token = null;
  updateUIForLoggedOutUser();
  sessionStorage.setItem(SIGN_OUT_NOTIFICATION_KEY, 'true');
  window.location.reload();
}

function updateUIForLoggedInUser(username) {
  const navbar = document.querySelector('.navbar');
  const navSignUpBtn = document.getElementById('navSignUpBtn');
  const profileDropdownWrapper = document.getElementById('profileDropdownWrapper');
  const navPending = document.getElementById('navPending');
  const navPublish = document.getElementById('navPublish');
  const mobileSignOutItem = document.getElementById('mobileSignOutItem');
  if (navbar) navbar.classList.remove('logged-out');
  if (navSignUpBtn) navSignUpBtn.style.setProperty('display', 'none', 'important');
  if (profileDropdownWrapper) profileDropdownWrapper.style.display = 'block';
  if (mobileSignOutItem) mobileSignOutItem.style.display = 'list-item';
  loadProfileDropdown();
  if (authState.currentUser && authState.currentUser.isAdmin) {
    if (navPublish) navPublish.style.display = 'block';
    if (navPending) navPending.style.display = 'none';
  } else {
    if (navPending) navPending.style.display = 'block';
    if (navPublish) navPublish.style.display = 'none';
  }
}

function updateUIForLoggedOutUser() {
  const navbar = document.querySelector('.navbar');
  const navSignUpBtn = document.getElementById('navSignUpBtn');
  const profileDropdownWrapper = document.getElementById('profileDropdownWrapper');
  const navPending = document.getElementById('navPending');
  const navPublish = document.getElementById('navPublish');
  const mobileSignOutItem = document.getElementById('mobileSignOutItem');
  if (navbar) navbar.classList.add('logged-out');
  if (navSignUpBtn) {
    navSignUpBtn.style.setProperty('display', 'flex', 'important');
    navSignUpBtn.innerHTML = '<span>👤+</span> Sign In';
    navSignUpBtn.onclick = (e) => {
      e.preventDefault();
      openAuthModal(false);
    };
  }
  if (profileDropdownWrapper) profileDropdownWrapper.style.display = 'none';
  if (mobileSignOutItem) mobileSignOutItem.style.display = 'none';
  if (navPending) navPending.style.display = 'none';
  if (navPublish) navPublish.style.display = 'none';
}

function showLogoutMenu() {
  logoutUser();
}

function handleTitleImageError(image) {
  if (!image || image.dataset.imageErrorHandled) return;
  image.dataset.imageErrorHandled = 'true';
  image.style.display = 'none';
  const fallback = document.createElement('span');
  fallback.className = 'image-load-fallback';
  fallback.setAttribute('role', 'img');
  fallback.setAttribute('aria-label', 'Cover image unavailable');
  fallback.textContent = 'Cover unavailable';
  image.parentElement?.appendChild(fallback);
}

function resetTitleImage(image) {
  image.parentElement?.querySelector('.image-load-fallback')?.remove();
  image.dataset.imageErrorHandled = '';
  image.style.display = '';
}

function handleTitleCardKeydown(event, card) {
  if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  card.click();
}

function handleActivationKeydown(event, element) {
  if (!['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  element.click();
}

function keepFocusInsideDialog(event, dialog, closeDialog) {
  if (event.key === 'Escape') {
    closeDialog();
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = Array.from(dialog.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
  )).filter((element) => element.offsetParent !== null);
  if (!focusable.length) return;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function setupEventListeners() {
  const navbar = document.querySelector('.navbar');
  const mobileMenuToggle = document.getElementById('mobileMenuToggle');
  const navMenu = document.getElementById('navMenu');
  const navMobileSignOut = document.getElementById('navMobileSignOut');
  const homeFeaturedCard = document.getElementById('homeFeaturedCard');
  const homeFeaturedDetailsBtn = document.getElementById('homeFeaturedDetailsBtn');

  if (homeFeaturedDetailsBtn) {
    homeFeaturedDetailsBtn.addEventListener('click', () => {
      const uploadId = homeFeaturedDetailsBtn.dataset.uploadId;
      if (uploadId) openTitleDetails(uploadId);
    });
  }

  if (homeFeaturedCard) {
    homeFeaturedCard.addEventListener('mouseenter', () => {
      homeFeaturedRotationPaused = true;
    });
    homeFeaturedCard.addEventListener('mouseleave', () => {
      homeFeaturedRotationPaused = false;
    });
    homeFeaturedCard.addEventListener('focusin', () => {
      homeFeaturedRotationPaused = true;
    });
    homeFeaturedCard.addEventListener('focusout', (event) => {
      if (!homeFeaturedCard.contains(event.relatedTarget)) {
        homeFeaturedRotationPaused = false;
      }
    });
  }
  window.addEventListener('resize', syncHomeFeaturedRotation);

  const closeMobileMenu = () => {
    if (!navbar || !mobileMenuToggle) return;
    navbar.classList.remove('menu-open');
    mobileMenuToggle.setAttribute('aria-expanded', 'false');
    mobileMenuToggle.setAttribute('aria-label', 'Open navigation menu');
  };

  if (mobileMenuToggle) {
    mobileMenuToggle.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const isOpen = navbar.classList.toggle('menu-open');
      mobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
      mobileMenuToggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    });
  }

  if (navMenu) {
    navMenu.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeMobileMenu();
    });
  }

  if (navMobileSignOut) {
    navMobileSignOut.addEventListener('click', (event) => {
      event.preventDefault();
      closeMobileMenu();
      logoutUser();
    });
  }

  document.addEventListener('click', (event) => {
    if (navbar && navbar.classList.contains('menu-open') && !navbar.contains(event.target)) closeMobileMenu();
  });

  const closeTitleDetailModalBtn = document.getElementById('closeTitleDetailModalBtn');
  if (closeTitleDetailModalBtn) {
    closeTitleDetailModalBtn.addEventListener('click', closeTitleDetailModal);
  }

  const detailModal = document.getElementById('titleDetailModal');
  if (detailModal) {
    detailModal.addEventListener('click', (event) => {
      if (event.target === detailModal) closeTitleDetailModal();
    });
    detailModal.addEventListener('keydown', (event) => {
      keepFocusInsideDialog(event, detailModal, closeTitleDetailModal);
    });
  }

  const reportModal = document.getElementById('reportModal');
  const closeReportModalBtn = document.getElementById('closeReportModalBtn');
  const reportForm = document.getElementById('reportForm');
  const detailReportBtn = document.getElementById('detailReportBtn');
  const detailCommentsList = document.getElementById('detailCommentsList');
  const reportsQueueContainer = document.getElementById('reportsQueueContainer');
  if (closeReportModalBtn) closeReportModalBtn.addEventListener('click', closeReportModal);
  if (reportModal) {
    reportModal.addEventListener('click', (event) => {
      if (event.target === reportModal) closeReportModal();
    });
    reportModal.addEventListener('keydown', (event) => {
      keepFocusInsideDialog(event, reportModal, closeReportModal);
    });
  }
  if (reportForm) reportForm.addEventListener('submit', handleReportSubmit);
  if (detailReportBtn) {
    detailReportBtn.addEventListener('click', () => {
      if (activeDetailUploadId) openReportForm('title', activeDetailUploadId);
    });
  }
  if (detailCommentsList) {
    detailCommentsList.addEventListener('click', (event) => {
      const reportButton = event.target.closest('.comment-report-btn');
      if (reportButton) openReportForm('comment', reportButton.dataset.commentId);
    });
  }
  if (reportsQueueContainer) {
    reportsQueueContainer.addEventListener('click', handleReportQueueAction);
  }

  const detailSynopsisToggleBtn = document.getElementById('detailSynopsisToggleBtn');
  if (detailSynopsisToggleBtn) {
    detailSynopsisToggleBtn.addEventListener('click', () => {
      const detailSynopsis = document.getElementById('detailTitleSynopsis');
      if (!detailSynopsis) return;

      const isExpanded = detailSynopsis.classList.toggle('is-expanded');
      detailSynopsis.classList.toggle('is-collapsed', !isExpanded);
      detailSynopsisToggleBtn.textContent = isExpanded ? 'See less' : 'See more';
      detailSynopsisToggleBtn.setAttribute('aria-expanded', String(isExpanded));
    });
  }

  const commentForm = document.getElementById('commentForm');
  if (commentForm) {
    commentForm.addEventListener('submit', handleCommentSubmit);
  }
  const navSignUpBtn = document.getElementById('navSignUpBtn');
  if (navSignUpBtn && !authState.isLoggedIn) {
    navSignUpBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openAuthModal(false);
    });
  }
  const closeModalBtn = document.getElementById('closeModalBtn');
  const authForm = document.getElementById('authForm');
  const toggleAuthModeBtn = document.getElementById('toggleAuthModeBtn');
  const adminSignInBtn = document.getElementById('adminSignInBtn');
  const closeVerifyModalBtn = document.getElementById('closeVerifyModalBtn');
  const verifyForm = document.getElementById('verifyForm');
  const closeDeleteConfirmBtn = document.getElementById('closeDeleteConfirmBtn');
  const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
  const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

  const detailBookmarkBtn = document.getElementById('detailBookmarkBtn');
  if (detailBookmarkBtn) {
    detailBookmarkBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (activeDetailUploadId) toggleBookmark(activeDetailUploadId, event);
    });
  }

  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', closeAuthModal);
  }

  if (authForm) {
    authForm.addEventListener('submit', handleAuthSubmit);
  }

  if (toggleAuthModeBtn) {
    toggleAuthModeBtn.addEventListener('click', toggleAuthMode);
  }
  const closeAdminSignUpModalBtn = document.getElementById('closeAdminSignUpModalBtn');
  const adminSignUpForm = document.getElementById('adminSignUpForm');
  const backToLoginBtn = document.getElementById('backToLoginBtn');

  if (closeAdminSignUpModalBtn) {
    closeAdminSignUpModalBtn.addEventListener('click', closeAdminSignUpModal);
  }

  if (adminSignUpForm) {
    adminSignUpForm.addEventListener('submit', handleAdminSignUpSubmit);
  }

  if (backToLoginBtn) {
    backToLoginBtn.addEventListener('click', (e) => {
      e.preventDefault();
      closeAdminSignUpModal();
      openAuthModal(false);
    });
  }

  if (closeVerifyModalBtn) {
    closeVerifyModalBtn.addEventListener('click', closeVerifyModal);
  }

  if (verifyForm) {
    verifyForm.addEventListener('submit', handleVerifySubmit);
  }

  if (closeDeleteConfirmBtn) {
    closeDeleteConfirmBtn.addEventListener('click', closeDeleteConfirmModal);
  }

  if (cancelDeleteBtn) {
    cancelDeleteBtn.addEventListener('click', closeDeleteConfirmModal);
  }

  if (confirmDeleteBtn) {
    confirmDeleteBtn.addEventListener('click', confirmPermanentDelete);
  }

  const deleteConfirmModal = document.getElementById('deleteConfirmModal');
  if (deleteConfirmModal) {
    deleteConfirmModal.addEventListener('click', (event) => {
      if (event.target === deleteConfirmModal) closeDeleteConfirmModal();
    });
  }
  setupVerifyDigitInputs();
  const uploadTitleForm = document.getElementById('uploadTitleForm');
  if (uploadTitleForm) {
    uploadTitleForm.addEventListener('submit', handleUploadSubmit);
  }
  setupFileDropzone();
  const profileSaveBtn = document.getElementById('profileSaveBtn');
  const profileCancelBtn = document.getElementById('profileCancelBtn');
  const profilePictureInput = document.getElementById('profilePictureInput');
  const profileAboutMeInput = document.getElementById('profileAboutMeInput');

  if (profileSaveBtn) {
    profileSaveBtn.addEventListener('click', handleProfileSave);
  }

  if (profileCancelBtn) {
    profileCancelBtn.addEventListener('click', loadUserProfile);
  }

  if (profilePictureInput) {
    profilePictureInput.addEventListener('change', handleProfilePictureChange);
  }
  const profileUploadFileBtn = document.getElementById('profileUploadFileBtn');
  if (profileUploadFileBtn) {
    profileUploadFileBtn.addEventListener('click', () => {
      profilePictureInput.click();
    });
  }

  if (profileAboutMeInput) {
    profileAboutMeInput.addEventListener('input', (e) => {
      const charCount = document.getElementById('charCount');
      if (charCount) {
        charCount.textContent = `${e.target.value.length}/300`;
      }
    });
  }
  const navProfileMiniBtn = document.getElementById('navProfileMiniBtn');
  const profileDropdownCard = document.getElementById('profileDropdownCard');
  const dropdownEditProfileBtn = document.getElementById('dropdownEditProfileBtn');
  const dropdownLogoutBtn = document.getElementById('dropdownLogoutBtn');

  if (navProfileMiniBtn) {
    navProfileMiniBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isVisible = profileDropdownCard.style.display === 'block';
      if (!isVisible) {
        loadProfileDropdown();
      }
      profileDropdownCard.style.display = isVisible ? 'none' : 'block';
    });
  }

  if (dropdownEditProfileBtn) {
    dropdownEditProfileBtn.addEventListener('click', (e) => {
      e.preventDefault();
      profileDropdownCard.style.display = 'none';
      showPage('viewProfile');
      loadUserProfile();
    });
  }

  if (dropdownLogoutBtn) {
    dropdownLogoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      profileDropdownCard.style.display = 'none';
      logoutUser();
    });
  }
  document.addEventListener('click', (e) => {
    const profileDropdownWrapper = document.getElementById('profileDropdownWrapper');
    if (profileDropdownWrapper && !profileDropdownWrapper.contains(e.target)) {
      profileDropdownCard.style.display = 'none';
    }
  });
  const navSearchInput = document.getElementById('navSearchInput');
  if (navSearchInput) {
    navSearchInput.addEventListener('input', (event) => {
      currentSearchQuery = (event.target.value || '').trim().toLowerCase();
      clearTimeout(searchHideTimeout);

      if (!currentSearchQuery) {
        hideSearchSuggestions();
        loadTitles();
        return;
      }

      renderSearchResults();
      searchHideTimeout = setTimeout(() => {
        hideSearchSuggestions();
      }, 1400);
    });

    navSearchInput.addEventListener('blur', () => {
      searchHideTimeout = setTimeout(() => {
        hideSearchSuggestions();
      }, 180);
    });

    navSearchInput.addEventListener('focus', () => {
      clearTimeout(searchHideTimeout);
      if (currentSearchQuery) {
        renderSearchResults();
      }
    });
  }
  const navHome = document.getElementById('navHome');
  const navBrowse = document.getElementById('navBrowse');
  const navProfile = document.getElementById('navProfile');
  const navPending = document.getElementById('navPending');
  const navPublish = document.getElementById('navPublish');
  const navBookmarksBtn = document.getElementById('navBookmarksBtn');
  const navMobileBookmarksBtn = document.getElementById('navMobileBookmarksBtn');
  const browseTitlesContainer = document.getElementById('browseTitlesContainer');
  const browseSortSelect = document.getElementById('browseSortSelect');
  const browseGenreSections = document.getElementById('browseGenreSections');
  const browsePopularIndicators = document.getElementById('browsePopularIndicators');
  const browseAllLink = document.getElementById('browseAllLink');
  const browseBackLink = document.getElementById('browseBackLink');
  
  if (navHome) navHome.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkViewActive = false;
    updateBookmarkButtonState();
    showPage('viewHome');
    navHome.classList.add('active-tab');
    if (navBrowse) navBrowse.classList.remove('active-tab');
    if (navProfile) navProfile.classList.remove('active-tab');
    if (navPending) navPending.classList.remove('active-tab');
    if (navPublish) navPublish.classList.remove('active-tab');
    loadTitles();
  });
  
  if (navBrowse) navBrowse.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkViewActive = false;
    updateBookmarkButtonState();
    showPage('viewBrowse');
    navBrowse.classList.add('active-tab');
    if (navHome) navHome.classList.remove('active-tab');
    if (navProfile) navProfile.classList.remove('active-tab');
    if (navPending) navPending.classList.remove('active-tab');
    if (navPublish) navPublish.classList.remove('active-tab');
    loadTitles();
  });

  if (navProfile) navProfile.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkViewActive = false;
    updateBookmarkButtonState();
    showPage('viewProfile');
    navProfile.classList.add('active-tab');
    navHome?.classList.remove('active-tab');
    navBrowse?.classList.remove('active-tab');
    navPending?.classList.remove('active-tab');
    navPublish?.classList.remove('active-tab');
    loadUserProfile();
  });

  if (navPending) navPending.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkViewActive = false;
    updateBookmarkButtonState();
    showPage('viewPending');
    navPending.classList.add('active-tab');
    if (navHome) navHome.classList.remove('active-tab');
    if (navBrowse) navBrowse.classList.remove('active-tab');
    if (navProfile) navProfile.classList.remove('active-tab');
    if (navPublish) navPublish.classList.remove('active-tab');
    loadPendingUploads();
  });

  if (navPublish) navPublish.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkViewActive = false;
    updateBookmarkButtonState();
    showPage('viewPublish');
    navPublish.classList.add('active-tab');
    if (navHome) navHome.classList.remove('active-tab');
    if (navBrowse) navBrowse.classList.remove('active-tab');
    if (navProfile) navProfile.classList.remove('active-tab');
    if (navPending) navPending.classList.remove('active-tab');
    loadPublishQueue();
    loadReports();
  });

  if (navBookmarksBtn) {
    navBookmarksBtn.addEventListener('click', (e) => {
      e.preventDefault();
      bookmarkViewActive = !bookmarkViewActive;
      updateBookmarkButtonState();
      showPage('viewBrowse');
      navBrowse?.classList.add('active-tab');
      navHome?.classList.remove('active-tab');
      navProfile?.classList.remove('active-tab');
      navPending?.classList.remove('active-tab');
      navPublish?.classList.remove('active-tab');
      loadTitles();
    });
  }

  if (navMobileBookmarksBtn && navBookmarksBtn) {
    navMobileBookmarksBtn.addEventListener('click', () => navBookmarksBtn.click());
  }

  if (browseSortSelect) {
    browseSortSelect.addEventListener('change', applyBrowseSort);
  }

  const browseAuthorFilter = document.getElementById('browseAuthorFilter');
  const browseGenreFilter = document.getElementById('browseGenreFilter');
  const browseGenreFilterControl = document.getElementById('browseGenreFilterControl');
  const clearBrowseFiltersBtn = document.getElementById('clearBrowseFiltersBtn');
  if (browseAuthorFilter) browseAuthorFilter.addEventListener('input', renderBrowseTitles);
  if (browseGenreFilter && browseGenreFilterControl) {
    browseGenreFilter.addEventListener('input', () => {
      const entries = browseGenreFilter.value.split(',');
      if (entries.length > 1) {
        entries.slice(0, -1).forEach((genre) => addBrowseGenreChip(browseGenreFilterControl, genre));
        browseGenreFilter.value = entries[entries.length - 1];
      }
      renderBrowseTitles();
    });
    browseGenreFilter.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ',') return;
      event.preventDefault();
      addBrowseGenreChip(browseGenreFilterControl, browseGenreFilter.value);
      browseGenreFilter.value = '';
      renderBrowseTitles();
    });
    browseGenreFilter.addEventListener('blur', () => {
      if (!browseGenreFilter.value.trim()) return;
      addBrowseGenreChip(browseGenreFilterControl, browseGenreFilter.value);
      browseGenreFilter.value = '';
      renderBrowseTitles();
    });
  }
  if (clearBrowseFiltersBtn) {
    clearBrowseFiltersBtn.addEventListener('click', () => {
      if (browseAuthorFilter) browseAuthorFilter.value = '';
      if (browseGenreFilter) browseGenreFilter.value = '';
      browseGenreFilterControl?.querySelectorAll('.genre-filter-chip').forEach((chip) => chip.remove());
      renderBrowseTitles();
      browseAuthorFilter?.focus();
    });
  }

  const customSortDropdown = document.getElementById('customSortDropdown');
  const customSortTrigger = document.getElementById('customSortTrigger');
  const customSortOptions = document.getElementById('customSortOptions');
  const customSortValue = document.getElementById('customSortValue');

  if (customSortDropdown && customSortTrigger && customSortOptions && browseSortSelect) {
    Array.from(browseSortSelect.options).forEach((option) => {
      const customOption = document.createElement('button');
      customOption.type = 'button';
      customOption.className = 'custom-sort-option';
      customOption.dataset.value = option.value;
      customOption.textContent = option.textContent;
      customOption.setAttribute('role', 'option');
      customOption.addEventListener('click', () => {
        browseSortSelect.value = option.value;
        browseSortSelect.dispatchEvent(new Event('change'));
        customSortValue.textContent = option.textContent;
        customSortOptions.querySelectorAll('.custom-sort-option').forEach((item) => {
          item.classList.toggle('is-selected', item === customOption);
          item.setAttribute('aria-selected', String(item === customOption));
        });
        customSortDropdown.classList.remove('is-open');
        customSortTrigger.setAttribute('aria-expanded', 'false');
      });
      customSortOptions.appendChild(customOption);
    });

    const toggleCustomSort = () => {
      const isOpen = customSortDropdown.classList.toggle('is-open');
      customSortTrigger.setAttribute('aria-expanded', String(isOpen));
    };
    customSortTrigger.addEventListener('click', toggleCustomSort);
    customSortTrigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleCustomSort();
        customSortOptions.querySelector('.custom-sort-option')?.focus();
      }
    });
    customSortOptions.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        customSortDropdown.classList.remove('is-open');
        customSortTrigger.setAttribute('aria-expanded', 'false');
        customSortTrigger.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (!customSortDropdown.contains(event.target)) {
        customSortDropdown.classList.remove('is-open');
        customSortTrigger.setAttribute('aria-expanded', 'false');
      }
    });
    customSortOptions.querySelector('.custom-sort-option')?.classList.add('is-selected');
  }

  if (browseAllLink) {
    browseAllLink.addEventListener('click', () => {
      document.getElementById('browseTitlesContainer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (browsePopularIndicators) {
    browsePopularIndicators.addEventListener('click', (event) => {
      const dot = event.target.closest('.browse-carousel-dot');
      if (!dot) return;

      const row = document.getElementById('browseTitlesContainer');
      if (!row) return;
      const cards = Array.from(row.querySelectorAll('.title-card'))
        .filter((card) => card.style.display !== 'none');
      const card = cards[Number(dot.dataset.carouselIndex)];
      if (!card) return;

      const rowStart = row.getBoundingClientRect().left + row.clientLeft;
      const targetLeft = row.scrollLeft + card.getBoundingClientRect().left - rowStart;
      row.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    });
  }

  if (browseTitlesContainer) {
    browseTitlesContainer.addEventListener('scroll', () => {
      updateBrowseCarouselCardStates(browseTitlesContainer);
    }, { passive: true });
  }

  if (browseBackLink) {
    browseBackLink.addEventListener('click', () => {
      showPage('viewBrowse');
    });
  }

  if (browseGenreSections) {
    browseGenreSections.addEventListener('click', (event) => {
      const genreLink = event.target.closest('.browse-genre-link');
      if (!genreLink) return;
      showGenrePage(genreLink.dataset.target, genreLink.dataset.genre);
    });
  }
}

function openAuthModal(isSignUp = false) {
  authState.isSignUp = isSignUp;
  const authModal = document.getElementById('authModal');
  const modalTitle = document.getElementById('modalTitle');
  const confirmPasswordGroup = document.getElementById('confirmPasswordGroup');
  const submitAuthBtn = document.getElementById('submitAuthBtn');
  const toggleAuthText = document.getElementById('toggleAuthText');

  if (authModal) {
    authModal.classList.add('active');
    
    if (isSignUp) {
      modalTitle.textContent = 'Create Your Account';
      if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'block';
      submitAuthBtn.textContent = 'Sign Up';
      toggleAuthText.textContent = 'Already have an account?';
    } else {
      modalTitle.textContent = 'Sign In to Your Account';
      if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'none';
      submitAuthBtn.textContent = 'Sign In';
      toggleAuthText.textContent = "Don't have an account?";
    }
    document.getElementById('authForm').reset();
    clearAuthErrors();
  }
}

function closeAuthModal() {
  const authModal = document.getElementById('authModal');
  if (authModal) {
    authModal.classList.remove('active');
  }
  clearAuthErrors();
}

function toggleAuthMode() {
  authState.isSignUp = !authState.isSignUp;
  openAuthModal(authState.isSignUp);
}

function closeVerifyModal() {
  const verifyModal = document.getElementById('verifyModal');
  if (verifyModal) {
    verifyModal.classList.remove('active');
  }
  document.getElementById('verifyForm').reset();
  document.getElementById('verifyError').style.display = 'none';
}

function openAdminSignUpModal() {
  const adminSignUpModal = document.getElementById('adminSignUpModal');
  if (adminSignUpModal) {
    adminSignUpModal.classList.add('active');
  }
  document.getElementById('adminSignUpForm').reset();
  clearAdminSignUpErrors();
}

function closeAdminSignUpModal() {
  const adminSignUpModal = document.getElementById('adminSignUpModal');
  if (adminSignUpModal) {
    adminSignUpModal.classList.remove('active');
  }
  document.getElementById('adminSignUpForm').reset();
  clearAdminSignUpErrors();
}

function showAdminSignUpError(fieldId, message) {
  const errorElement = document.getElementById(fieldId);
  if (errorElement) {
    errorElement.textContent = message;
    errorElement.style.display = 'block';
  }
}

function clearAdminSignUpErrors() {
  const errorElements = document.querySelectorAll('#adminSignUpModal .error-msg');
  errorElements.forEach(el => {
    el.style.display = 'none';
  });
}

async function handleAdminSignUpSubmit(e) {
  e.preventDefault();
  clearAdminSignUpErrors();

  const username = document.getElementById('adminRegUsername').value.trim();
  const password = document.getElementById('adminRegPassword').value;

  let hasErrors = false;

  if (!username) {
    showAdminSignUpError('adminRegUsernameError', 'Username is required.');
    hasErrors = true;
  }

  if (!password) {
    showAdminSignUpError('adminRegPasswordError', 'Password is required.');
    hasErrors = true;
  }

  if (hasErrors) return;

  try {
    const response = await fetch(API_URL + '/auth/admin-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await response.json();

    if (!response.ok) {
      showAdminSignUpError('adminRegUsernameError', data.error || 'Failed to create admin account');
      return;
    }
    saveUserSession(data.token, data.user);
    closeAdminSignUpModal();
    updateUIForLoggedInUser(data.user.username);
    showNotification(`Admin account created successfully! Welcome, ${data.user.username}.`, 'success', 'Sign up successful');
    const uploadSection = document.querySelector('.upload-section');
    if (uploadSection) {
      uploadSection.style.display = 'block';
      uploadSection.scrollIntoView({ behavior: 'smooth' });
    }

    loadTitles();
  } catch (error) {
    console.error('Error:', error);
    showAdminSignUpError('adminRegUsernameError', '❌ Server not running! Start the backend with: npm start');
  }
}

function validateUsername(username) {
  return username.length >= 3;
}

function validatePassword(password) {
  return password.length >= 6;
}

function clearAuthErrors() {
  const errorElements = document.querySelectorAll('.error-msg');
  errorElements.forEach(el => {
    el.style.display = 'none';
  });
}

function showAuthError(fieldId, message) {
  const errorElement = document.getElementById(fieldId);
  if (errorElement) {
    errorElement.textContent = message;
    errorElement.style.display = 'block';
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;
  const confirmPassword = document.getElementById('authConfirmPassword')?.value;

  let hasErrors = false;
  if (!username) {
    showAuthError('usernameError', 'Username is required.');
    hasErrors = true;
  } else if (!validateUsername(username)) {
    showAuthError('usernameError', 'Username must be at least 3 characters long.');
    hasErrors = true;
  }
  if (!password) {
    showAuthError('passwordError', 'Password is required.');
    hasErrors = true;
  } else if (authState.isSignUp ? password.length < 12 : !validatePassword(password)) {
    showAuthError('passwordError', authState.isSignUp
      ? 'Password must be at least 12 characters long.'
      : 'Password must be at least 6 characters long.');
    hasErrors = true;
  }

  if (authState.isSignUp) {
    if (!confirmPassword) {
      showAuthError('confirmPasswordError', 'Please confirm your password.');
      hasErrors = true;
    } else if (password !== confirmPassword) {
      showAuthError('confirmPasswordError', 'Passwords do not match.');
      hasErrors = true;
    }
  }

  if (hasErrors) return;
  const isSignUp = authState.isSignUp;
  const endpoint = isSignUp ? '/auth/signup' : '/auth/signin';
  const payload = isSignUp 
    ? { username, password }
    : { username, password };

  try {
    const response = await fetch(API_URL + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      showAuthError('usernameError', data.error || 'Authentication failed');
      return;
    }
    saveUserSession(data.token, data.user);
    closeAuthModal();
    updateUIForLoggedInUser(data.user.username);
    showNotification(
      isSignUp
        ? `Your account was created successfully. Welcome, ${data.user.username}!`
        : `Welcome, ${data.user.username}! You are now logged in.`,
      'success',
      isSignUp ? 'Sign up successful' : 'Login successful'
    );
    const uploadSection = document.querySelector('.upload-section');
    if (uploadSection) {
      uploadSection.style.display = 'block';
      uploadSection.scrollIntoView({ behavior: 'smooth' });
    }
    loadTitles();
  } catch (error) {
    console.error('Error:', error);
    showAuthError('usernameError', '❌ Server not running! Start the backend with: npm start');
  }
}

function openVerifyModal() {
  const verifyModal = document.getElementById('verifyModal');
  if (verifyModal) {
    verifyModal.classList.add('active');
  }
  document.getElementById('verifyForm').reset();
  document.getElementById('verifyError').style.display = 'none';
  setTimeout(() => {
    document.getElementById('digit1').focus();
  }, 100);
}

function setupVerifyDigitInputs() {
  const digitInputs = document.querySelectorAll('.verify-digit');
  
  digitInputs.forEach((input, index) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace') {
        e.preventDefault();
        input.value = '';
        if (index > 0) {
          digitInputs[index - 1].focus();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (index > 0) digitInputs[index - 1].focus();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (index < digitInputs.length - 1) digitInputs[index + 1].focus();
      }
    });

    input.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/[^0-9]/g, '');
      if (e.target.value.length === 1 && index < digitInputs.length - 1) {
        digitInputs[index + 1].focus();
      }
    });

    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pastedData = (e.clipboardData || window.clipboardData).getData('text');
      const digits = pastedData.replace(/[^0-9]/g, '').split('');
      
      digits.forEach((digit, i) => {
        if (index + i < digitInputs.length) {
          digitInputs[index + i].value = digit;
        }
      });
      
      if (digits.length > 0) {
        digitInputs[Math.min(index + digits.length - 1, digitInputs.length - 1)].focus();
      }
    });
  });
}

async function handleVerifySubmit(e) {
  e.preventDefault();
  
  const digits = [1, 2, 3, 4, 5, 6]
    .map(n => document.getElementById(`digit${n}`).value)
    .join('');

  if (digits.length !== 6) {
    showVerifyError('Please enter all 6 digits.');
    return;
  }

  try {
    const response = await fetch(API_URL + '/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: authState.pendingEmail,
        code: digits
      })
    });

    const data = await response.json();

    if (!response.ok) {
      showVerifyError(data.error || 'Verification failed');
      return;
    }
    saveUserSession(data.token, data.user);
    closeVerifyModal();
    updateUIForLoggedInUser(data.user.email);
    showNotification(`Welcome, ${data.user.name}! Your account is ready.`, 'success', 'Sign up successful');
    const uploadSection = document.querySelector('.upload-section');
    if (uploadSection) {
      uploadSection.style.display = 'block';
      uploadSection.scrollIntoView({ behavior: 'smooth' });
    }
    loadTitles();
  } catch (error) {
    console.error('Error:', error);
    showVerifyError('Connection error. Make sure server is running on localhost:3000');
  }
}

function showVerifyError(message) {
  const verifyError = document.getElementById('verifyError');
  if (verifyError) {
    verifyError.textContent = message;
    verifyError.style.display = 'block';
  }
}

function showPage(pageId) {
  const pages = document.querySelectorAll('.page-view');
  pages.forEach(page => {
    page.style.display = 'none';
  });
  
  const targetPage = document.getElementById(pageId);
  if (targetPage) {
    targetPage.style.display = 'block';
  }
  syncHomeFeaturedRotation();
}

function getBookmarkedUploadIds() {
  try {
    return JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || '[]');
  } catch {
    return [];
  }
}

function isUploadBookmarked(uploadId) {
  return getBookmarkedUploadIds().includes(uploadId);
}

function saveBookmarkedUploadIds(ids) {
  localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(ids));
}

function toggleBookmark(uploadId, event) {
  if (event) event.stopPropagation();
  const ids = getBookmarkedUploadIds();
  const index = ids.indexOf(uploadId);

  if (index >= 0) {
    ids.splice(index, 1);
  } else {
    ids.push(uploadId);
  }

  saveBookmarkedUploadIds(ids);
  syncBookmarkButtons();
  updateBookmarkButtonState();

  if (activeDetailUploadId === uploadId) {
    syncDetailBookmarkButton();
  }

  if (bookmarkViewActive) {
    loadTitles();
  }
}

function syncBookmarkButtons() {
  const bookmarkButtons = document.querySelectorAll('.title-card-bookmark-btn, .detail-bookmark-btn');

  bookmarkButtons.forEach((button) => {
    const buttonUploadId = button.getAttribute('data-upload-id');
    if (!buttonUploadId) return;

    const isBookmarked = isUploadBookmarked(buttonUploadId);
    button.textContent = isBookmarked ? '★' : '☆';
    button.title = isBookmarked ? 'Remove bookmark' : 'Add bookmark';
    button.classList.toggle('is-bookmarked', isBookmarked);
  });
}

function updateBookmarkButtonState() {
  const navBookmarksBtn = document.getElementById('navBookmarksBtn');
  const navMobileBookmarksBtn = document.getElementById('navMobileBookmarksBtn');
  if (!navBookmarksBtn) return;

  navBookmarksBtn.classList.toggle('is-active', bookmarkViewActive);
  navBookmarksBtn.innerHTML = bookmarkViewActive
    ? '<span>📑</span> Bookmarks'
    : '<span>🔖</span> Bookmarks';
  if (navMobileBookmarksBtn) {
    navMobileBookmarksBtn.classList.toggle('is-active', bookmarkViewActive);
    navMobileBookmarksBtn.setAttribute('aria-pressed', String(bookmarkViewActive));
    navMobileBookmarksBtn.setAttribute('aria-label', bookmarkViewActive ? 'Close bookmarks' : 'Open bookmarks');
  }
}

function syncDetailBookmarkButton() {
  const detailBookmarkBtn = document.getElementById('detailBookmarkBtn');
  if (!detailBookmarkBtn || !activeDetailUploadId) return;

  const isBookmarked = isUploadBookmarked(activeDetailUploadId);
  detailBookmarkBtn.textContent = isBookmarked ? '★' : '☆';
  detailBookmarkBtn.title = isBookmarked ? 'Remove bookmark' : 'Add bookmark';
  detailBookmarkBtn.classList.toggle('is-bookmarked', isBookmarked);
}

function setupFileDropzone() {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('comicFileInput');
  const filePreview = document.getElementById('filePreview');

  if (!dropzone || !fileInput) return;
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.style.backgroundColor = 'rgba(100, 150, 255, 0.1)';
    dropzone.style.borderColor = '#6496ff';
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.style.backgroundColor = '';
    dropzone.style.borderColor = '';
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.style.backgroundColor = '';
    dropzone.style.borderColor = '';

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      fileInput.files = files;
      handleFileSelect(files[0]);
    }
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileSelect(e.target.files[0]);
    }
  });
  const uploadFileBtn = document.getElementById('uploadCoverFileBtn');
  if (uploadFileBtn) {
    uploadFileBtn.addEventListener('click', () => {
      fileInput.click();
    });
  }

  function handleFileSelect(file) {
    if (file.type !== 'image/png') {
      alert('Please upload a PNG image.');
      return;
    }
    if (file.size > 36 * 1024 * 1024) {
      alert('Cover images must be smaller than 36 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const previewImage = document.createElement('img');
      previewImage.src = e.target.result;
      previewImage.alt = 'Preview';
      previewImage.style.maxWidth = '100%';
      previewImage.style.maxHeight = '200px';
      previewImage.style.borderRadius = '8px';
      filePreview.textContent = '';
      filePreview.appendChild(previewImage);
      filePreview.style.display = 'block';
    };
    reader.readAsDataURL(file);
  }
}

async function handleUploadSubmit(e) {
  e.preventDefault();

  if (!authState.isLoggedIn) {
    alert('Please log in to upload a title.');
    openAuthModal(true);
    return;
  }

  const titleInput = document.getElementById('comicTitleInput');
  const authorInput = document.getElementById('authorNameInput');
  const synopsisInput = document.getElementById('synopsisInput');
  const genreInput = document.getElementById('genreInput');
  const fileInput = document.getElementById('comicFileInput');
  const form = document.getElementById('uploadTitleForm');
  const editId = form.getAttribute('data-edit-id');

  if (!titleInput.value.trim()) {
    alert('Please enter a title name.');
    return;
  }

  if (!editId && !fileInput.files.length) {
    alert('Please select an image file.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const endpoint = editId ? `/uploads/${editId}` : '/uploads';
      const method = editId ? 'PUT' : 'POST';

      const payload = {
        title: titleInput.value.trim(),
        author: authorInput.value.trim(),
        synopsis: synopsisInput.value.trim(),
        genre: genreInput.value.trim()
      };
      if (e.target.result) {
        payload.image = e.target.result;
      }

      const response = await fetch(API_URL + endpoint, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + authState.token
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        alert('Error: ' + data.error);
        return;
      }
      document.getElementById('uploadTitleForm').reset();
      form.removeAttribute('data-edit-id');
      document.getElementById('filePreview').style.display = 'none';

      const message = editId ? 'Submission updated successfully!' : 'Title submitted for review!';
      alert(message);
      loadPendingUploads();
    } catch (error) {
      console.error('Error:', error);
      alert('Upload error. Make sure server is running.');
    }
  };
  if (fileInput.files.length) {
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    reader.onload({ target: { result: null } });
  }
}

function getFilteredUploads() {
  const baseUploads = bookmarkViewActive
    ? loadedUploads.filter(upload => isUploadBookmarked(upload.id))
    : loadedUploads;

  if (!currentSearchQuery) {
    return baseUploads;
  }

  return baseUploads.filter(upload => {
    const title = (upload.title || '').toLowerCase();
    const author = (upload.author || upload.uploadedBy || '').toLowerCase();
    return title.includes(currentSearchQuery) || author.includes(currentSearchQuery);
  });
}

function getBrowseFilteredUploads() {
  const authorFilter = (document.getElementById('browseAuthorFilter')?.value || '').trim().toLowerCase();
  const browseGenreFilterControl = document.getElementById('browseGenreFilterControl');
  const selectedGenres = Array.from(browseGenreFilterControl?.querySelectorAll('.genre-filter-chip') || [])
    .map((chip) => chip.dataset.genre || '');
  const pendingGenres = (document.getElementById('browseGenreFilter')?.value || '')
    .split(',')
    .map((genre) => genre.trim().toLowerCase())
    .filter(Boolean);
  const genreFilters = [...selectedGenres.map((genre) => genre.toLowerCase()), ...pendingGenres];
  return getFilteredUploads().filter((upload) => {
    const author = String(upload.author || upload.uploadedBy || '').toLowerCase();
    const genres = String(upload.genre || 'Unspecified').split(',').map((genre) => genre.trim().toLowerCase());
    return (!authorFilter || author.includes(authorFilter)) &&
      (!genreFilters.length || genreFilters.every((filter) => genres.some((genre) => genre.includes(filter))));
  });
}

function addBrowseGenreChip(chipsContainer, genre) {
  const value = String(genre || '').trim();
  if (!chipsContainer || !value) return;

  const duplicate = Array.from(chipsContainer.querySelectorAll('.genre-filter-chip'))
    .some((chip) => (chip.dataset.genre || '').toLowerCase() === value.toLowerCase());
  if (duplicate) return;

  const chip = document.createElement('span');
  chip.className = 'genre-filter-chip';
  chip.dataset.genre = value;

  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'genre-filter-chip-remove';
  removeButton.setAttribute('aria-label', `Remove genre ${value}`);
  removeButton.textContent = '×';
  removeButton.addEventListener('click', () => {
    chip.remove();
    document.getElementById('browseGenreFilter')?.focus();
    renderBrowseTitles();
  });

  const label = document.createElement('span');
  label.textContent = value;
  chip.append(removeButton, label);
  const input = chipsContainer.querySelector('#browseGenreFilter');
  chipsContainer.insertBefore(chip, input);
}

function setRequestStatus(element, message, retry) {
  if (!element) return;
  element.setAttribute('role', retry ? 'alert' : 'status');
  element.setAttribute('aria-live', retry ? 'assertive' : 'polite');
  element.replaceChildren();
  if (!message) return;

  const text = document.createElement('span');
  text.textContent = message;
  element.appendChild(text);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'request-retry-btn';
    button.textContent = 'Try again';
    button.addEventListener('click', retry);
    element.appendChild(button);
  }
}

function setContainerStatus(container, message, retry) {
  if (!container) return;
  const status = document.createElement('p');
  status.className = 'empty-state';
  status.setAttribute('role', 'alert');
  status.textContent = message;
  container.replaceChildren(status);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'request-retry-btn';
    button.textContent = 'Try again';
    button.addEventListener('click', retry);
    container.appendChild(button);
  }
}

function setTitleLoadStatus(message, retry) {
  ['homeTitleLoadStatus', 'browseTitleLoadStatus'].forEach((id) => {
    setRequestStatus(document.getElementById(id), message, retry);
  });
}

function createTitleCardMarkup(upload) {
  const avgRating = upload.avgRating || 0;
  const isBookmarked = isUploadBookmarked(upload.id);
  const escapedId = escapeHtml(upload.id);
  const escapedTitle = escapeHtml(upload.title);
  return `
    <div class="title-card" data-upload-id="${escapedId}" data-rating="${escapeHtml(avgRating)}" data-ratings="${escapeHtml(upload.totalRatings || 0)}" data-date="${escapeHtml(upload.uploadedAt || '')}" role="group" tabindex="0" aria-label="Title details for ${escapedTitle}. Press Enter or Space to open." onclick="openTitleDetailsFromCard(this, event)" onkeydown="handleTitleCardKeydown(event, this)">
      <div class="title-card-image-container">
        <img src="${API_URL}/uploads/${escapedId}/image" alt="${escapedTitle} cover" class="title-card-image" loading="lazy" decoding="async" onerror="handleTitleImageError(this)">
        <button class="title-card-comment-btn" data-upload-id="${escapedId}" onclick="openCommentSection(this, event)" aria-label="Open comments for ${escapedTitle}">💬</button>
        <div class="title-card-top-stack">
          <div class="title-card-rating-compact" data-upload-id="${escapedId}" role="button" tabindex="0" aria-label="Rate ${escapedTitle}" onclick="expandRating(this, event)" onkeydown="handleActivationKeydown(event, this)">
            <span class="rating-display">⭐${escapeHtml(avgRating)}</span>
          </div>
          <button class="title-card-bookmark-btn ${isBookmarked ? 'is-bookmarked' : ''}" data-upload-id="${escapedId}" onclick="toggleBookmark('${escapedId}', event)" aria-label="${isBookmarked ? 'Remove bookmark for' : 'Bookmark'} ${escapedTitle}">
            ${isBookmarked ? '★' : '☆'}
          </button>
        </div>
      </div>
      <div class="title-card-info">
        <h4 class="title-card-title">${escapedTitle}</h4>
        <p class="title-card-author">by ${escapeHtml(upload.author || upload.uploadedBy)}</p>
        <p class="title-card-synopsis">${escapeHtml(upload.synopsis || 'No synopsis available.')}</p>
        <p class="title-card-genre">Genre: ${escapeHtml(upload.genre || 'Unspecified')}</p>
      </div>
      <div class="title-card-rating-expanded" data-upload-id="${escapedId}" style="display: none;">
        <div class="stars" data-upload-id="${escapedId}">
          ${[1, 2, 3, 4, 5].map(star => `
            <button type="button" class="star" data-rating="${star}" aria-label="Rate ${star} out of 5 stars">★</button>
          `).join('')}
        </div>
        <button class="rating-close-btn" onclick="collapseRating(this, event)" aria-label="Close rating">✕</button>
      </div>
    </div>
  `;
}

function renderBrowseTitles() {
  const browseTitlesContainer = document.getElementById('browseTitlesContainer');
  const browseGenreSections = document.getElementById('browseGenreSections');
  if (!browseTitlesContainer) return;

  const visibleUploads = getBrowseFilteredUploads();
  const titleHTML = visibleUploads.map(createTitleCardMarkup).join('');
  const hasFilters = Boolean(
    document.getElementById('browseAuthorFilter')?.value.trim() ||
    document.getElementById('browseGenreFilter')?.value
  );
  browseTitlesContainer.innerHTML = titleHTML || (
    hasFilters
      ? '<p class="empty-state">No titles match these filters.</p>'
      : bookmarkViewActive
        ? '<p class="empty-state">No bookmarked titles yet.</p>'
        : '<p class="empty-state">No published titles yet.</p>'
  );
  browseTitlesContainer.setAttribute('aria-busy', 'false');
  attachRatingListeners(browseTitlesContainer);
  renderBrowseGenreSections(browseTitlesContainer, browseGenreSections);
  applyBrowseSort();

  const filterStatus = document.getElementById('browseFilterStatus');
  if (filterStatus) {
    filterStatus.textContent = hasFilters
      ? `${visibleUploads.length} title${visibleUploads.length === 1 ? '' : 's'} match your filters.`
      : '';
  }
}

function hideSearchSuggestions() {
  const searchSuggestions = document.getElementById('searchSuggestions');
  if (!searchSuggestions) return;

  searchSuggestions.innerHTML = '';
  searchSuggestions.classList.remove('active');
}

function renderSearchResults() {
  const searchSuggestions = document.getElementById('searchSuggestions');
  if (!searchSuggestions) return;

  const matches = getBrowseFilteredUploads();

  if (!currentSearchQuery) {
    hideSearchSuggestions();
    return;
  }

  const resultsHTML = matches.length
    ? matches.map(upload => `
        <button class="search-result-item" type="button" data-upload-id="${escapeHtml(upload.id)}">
          ${escapeHtml(upload.title)}
        </button>
      `).join('')
    : '<p class="search-empty-state">No matching titles found.</p>';

  searchSuggestions.innerHTML = resultsHTML;
  searchSuggestions.classList.toggle('active', matches.length > 0);

  searchSuggestions.querySelectorAll('.search-result-item').forEach((button) => {
    button.addEventListener('click', () => {
      const uploadId = button.getAttribute('data-upload-id');
      if (uploadId) {
        openTitleDetails(uploadId);
        hideSearchSuggestions();
      }
    });
  });
}

async function loadTitles() {
  setTitleLoadStatus('Loading titles...');
  document.getElementById('homeTitlesContainer')?.setAttribute('aria-busy', 'true');
  document.getElementById('browseTitlesContainer')?.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(API_URL + '/uploads?status=published');
    if (!response.ok) throw new Error('Unable to fetch published titles');
    const uploads = await response.json();
    if (!Array.isArray(uploads)) throw new Error('Unexpected published-title response');
    loadedUploads = uploads;
    updateHomeFeaturedUploads(uploads);

    const homeTitlesContainer = document.getElementById('homeTitlesContainer');
    setTitleLoadStatus('');
    homeTitlesContainer?.setAttribute('aria-busy', 'false');
    document.getElementById('browseTitlesContainer')?.setAttribute('aria-busy', 'false');

    if (currentSearchQuery) {
      renderSearchResults();
      return;
    }

    const visibleUploads = getFilteredUploads();
    const titleHTML = visibleUploads.map(createTitleCardMarkup).join('');

    if (homeTitlesContainer) {
      homeTitlesContainer.innerHTML = titleHTML || '<p class="empty-state">No published titles yet.</p>';
      homeTitlesContainer.setAttribute('aria-busy', 'false');
      homeTitlesContainer.querySelectorAll('.title-card').forEach((card, index) => {
        if (index >= 6) {
          card.remove();
          return;
        }
        const synopsis = card.querySelector('.title-card-synopsis');
        if (synopsis) synopsis.remove();
      });
      attachRatingListeners(homeTitlesContainer);
    }

    renderBrowseTitles();

    const browsePageTitle = document.getElementById('browsePageTitle');
    if (browsePageTitle) browsePageTitle.textContent = bookmarkViewActive ? 'Bookmarked' : 'Browse';
    const browseGenreSections = document.getElementById('browseGenreSections');
    if (browseGenreSections) browseGenreSections.style.display = bookmarkViewActive ? 'none' : '';
    if (browseAllLink) browseAllLink.style.display = bookmarkViewActive ? 'none' : '';
  } catch (error) {
    console.error('Error loading titles:', error);
    const message = 'Could not load titles. Check your connection and try again.';
    setTitleLoadStatus(message, loadTitles);
    document.getElementById('homeTitlesContainer')?.setAttribute('aria-busy', 'false');
    document.getElementById('browseTitlesContainer')?.setAttribute('aria-busy', 'false');
  }
}

function renderHomeFeaturedUpload(upload) {
  const showcase = document.getElementById('homeShowcase');
  const card = document.getElementById('homeFeaturedCard');
  const image = document.getElementById('homeFeaturedImage');
  const title = document.getElementById('homeFeaturedTitle');
  const author = document.getElementById('homeFeaturedAuthor');
  const genre = document.getElementById('homeFeaturedGenre');
  const detailsButton = document.getElementById('homeFeaturedDetailsBtn');
  if (!showcase || !card || !image || !title || !author || !genre || !detailsButton) return;

  homeFeaturedUploadId = upload.id;
  resetTitleImage(image);
  image.loading = 'lazy';
  image.decoding = 'async';
  image.alt = upload.title || 'Featured title cover';
  image.onerror = () => {
    handleTitleImageError(image);
  };
  image.src = `${API_URL}/uploads/${encodeURIComponent(upload.id)}/image`;
  title.textContent = upload.title || 'Untitled';
  author.textContent = `by ${upload.author || upload.uploadedBy || 'Unknown author'}`;
  genre.textContent = `Genre: ${upload.genre || 'Unspecified'}`;
  detailsButton.dataset.uploadId = upload.id;
  showcase.classList.add('has-feature');
  card.style.display = 'grid';
}

function updateHomeFeaturedUploads(uploads) {
  homeFeaturedUploads = Array.isArray(uploads) ? uploads : [];
  const showcase = document.getElementById('homeShowcase');
  const card = document.getElementById('homeFeaturedCard');

  if (homeFeaturedUploads.length === 0) {
    homeFeaturedUploadId = null;
    if (showcase) showcase.classList.remove('has-feature');
    if (card) card.style.display = 'none';
    syncHomeFeaturedRotation();
    return;
  }

  const currentUpload = homeFeaturedUploads.find(upload => upload.id === homeFeaturedUploadId);
  const nextUpload = currentUpload || homeFeaturedUploads[Math.floor(Math.random() * homeFeaturedUploads.length)];
  renderHomeFeaturedUpload(nextUpload);
  syncHomeFeaturedRotation();
}

function showRandomHomeFeaturedUpload() {
  if (homeFeaturedUploads.length < 2) return;

  const alternatives = homeFeaturedUploads.filter(upload => upload.id !== homeFeaturedUploadId);
  const nextUpload = alternatives[Math.floor(Math.random() * alternatives.length)];
  renderHomeFeaturedUpload(nextUpload);
}

function syncHomeFeaturedRotation() {
  const homePage = document.getElementById('viewHome');
  const isHomeVisible = homePage && homePage.style.display !== 'none';
  const previewHiddenForViewport = window.innerWidth <= 900;
  if (!isHomeVisible || previewHiddenForViewport || homeFeaturedUploads.length < 2) {
    if (!isHomeVisible || previewHiddenForViewport) homeFeaturedRotationPaused = false;
    if (homeFeaturedRotationTimer) {
      clearInterval(homeFeaturedRotationTimer);
      homeFeaturedRotationTimer = null;
    }
    return;
  }

  if (!homeFeaturedRotationTimer) {
    homeFeaturedRotationTimer = setInterval(() => {
      if (!document.hidden && !homeFeaturedRotationPaused) {
        showRandomHomeFeaturedUpload();
      }
    }, 5000);
  }
}

function renderBrowseGenreSections(sourceContainer, sectionsContainer) {
  if (!sourceContainer || !sectionsContainer) return;

  const genreGroups = new Map();
  sourceContainer.querySelectorAll('.title-card').forEach((card) => {
    const genres = card.querySelector('.title-card-genre').textContent
      .replace('Genre: ', '')
      .split(',')
      .map((genre) => genre.trim())
      .filter(Boolean);
    (genres.length ? genres : ['Unspecified']).forEach((genre) => {
      if (!genreGroups.has(genre)) genreGroups.set(genre, []);
      genreGroups.get(genre).push(card.cloneNode(true));
    });
  });

  sectionsContainer.innerHTML = '';
  let rowIndex = 0;
  const sortedGenreGroups = Array.from(genreGroups.entries()).sort((firstGroup, secondGroup) => {
    return secondGroup[1].length - firstGroup[1].length || firstGroup[0].localeCompare(secondGroup[0]);
  });

  sortedGenreGroups.forEach(([genre, cards]) => {
    const section = document.createElement('section');
    section.className = 'browse-genre-row';
    section.id = `browse-genre-${rowIndex}`;
    section.innerHTML = `<h3><button class="browse-genre-link" type="button" data-target="${section.id}" data-genre="${escapeHtml(genre)}">${escapeHtml(genre)} <span aria-hidden="true">›</span></button></h3><div class="browse-genre-cards"></div>`;
    const cardsContainer = section.querySelector('.browse-genre-cards');
    cards.forEach((card) => cardsContainer.appendChild(card));
    sectionsContainer.appendChild(section);
    attachRatingListeners(cardsContainer);
    rowIndex += 1;
  });

  setupBrowseCarouselAutoplay(sectionsContainer);
}

function setupBrowseCarouselAutoplay(sectionsContainer) {
  if (browseCarouselAutoplayTimer) {
    clearInterval(browseCarouselAutoplayTimer);
    browseCarouselAutoplayTimer = null;
  }

  const popularRow = document.getElementById('browseTitlesContainer');
  if (popularRow) updateBrowseCarouselCardStates(popularRow);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const rows = [
    popularRow,
    ...Array.from(sectionsContainer.querySelectorAll('.browse-genre-cards'))
  ].filter(Boolean);
  if (!rows.length) return;

  const hoveredRows = new WeakSet();
  const interactingRows = new WeakSet();
  const nextScrollAt = new WeakMap();
  const pauseAfterInteraction = (row) => nextScrollAt.set(row, Date.now() + 5000);

  rows.forEach((row) => {
    nextScrollAt.set(row, Date.now() + 5000);
    row.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') hoveredRows.add(row);
    });
    row.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') {
        hoveredRows.delete(row);
        pauseAfterInteraction(row);
      }
    });
    row.addEventListener('touchstart', () => interactingRows.add(row), { passive: true });
    const finishTouch = () => {
      interactingRows.delete(row);
      pauseAfterInteraction(row);
    };
    row.addEventListener('touchend', finishTouch, { passive: true });
    row.addEventListener('touchcancel', finishTouch, { passive: true });
    row.addEventListener('wheel', () => pauseAfterInteraction(row), { passive: true });
    row.addEventListener('focusin', () => hoveredRows.add(row));
    row.addEventListener('focusout', (event) => {
      if (!row.contains(event.relatedTarget)) {
        hoveredRows.delete(row);
        pauseAfterInteraction(row);
      }
    });
  });

  browseCarouselAutoplayTimer = setInterval(() => {
    const browsePage = document.getElementById('viewBrowse');
    const genreSections = document.getElementById('browseGenreSections');
    if (
      document.hidden ||
      !browsePage ||
      browsePage.style.display === 'none' ||
      !genreSections ||
      genreSections.style.display === 'none'
    ) return;

    const now = Date.now();
    rows.forEach((row) => {
      if (hoveredRows.has(row) || interactingRows.has(row) || now < nextScrollAt.get(row)) return;

      const maxScroll = row.scrollWidth - row.clientWidth;
      if (maxScroll <= 1) {
        nextScrollAt.set(row, now + 5000);
        return;
      }

      if (row.scrollLeft >= maxScroll - 2) {
        row.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        const rowLeft = row.getBoundingClientRect().left;
        const nextCard = Array.from(row.children).find((card) => {
          return card.getBoundingClientRect().left > rowLeft + 4;
        });
        const targetLeft = nextCard
          ? Math.min(row.scrollLeft + nextCard.getBoundingClientRect().left - rowLeft, maxScroll)
          : maxScroll;
        row.scrollTo({ left: targetLeft, behavior: 'smooth' });
      }

      nextScrollAt.set(row, now + 5000);
    });
  }, 250);
}

function updateBrowseCarouselCardStates(row) {
  const cards = Array.from(row.querySelectorAll('.title-card'));
  const carouselCards = cards.filter((card) => card.style.display !== 'none');
  cards.forEach((card) => {
    card.classList.remove('is-carousel-selected', 'is-carousel-unselected', 'is-carousel-edge');
  });

  if (!carouselCards.length) {
    document.getElementById('browsePopularIndicators')?.replaceChildren();
    return;
  }

  const rowRect = row.getBoundingClientRect();
  const rowStart = rowRect.left + row.clientLeft;
  const visibleCards = carouselCards.filter((card) => {
    const rect = card.getBoundingClientRect();
    return rect.right > rowStart && rect.left < rowRect.right;
  });

  const selectedCard = visibleCards.length ? visibleCards.reduce((closest, card) => {
    const distance = Math.abs(card.getBoundingClientRect().left - rowStart);
    return distance < Math.abs(closest.getBoundingClientRect().left - rowStart) ? card : closest;
  }, visibleCards[0]) : carouselCards[0];
  const selectedCenter = selectedCard.getBoundingClientRect().left + selectedCard.getBoundingClientRect().width / 2;
  const visibleUnselectedCards = visibleCards.filter((card) => card !== selectedCard);
  const leftmostUnselectedCard = visibleUnselectedCards[0];
  const farthestUnselectedCard = visibleUnselectedCards.reduce((farthest, card) => {
    if (!farthest) return card;
    const distance = Math.abs(card.getBoundingClientRect().left + card.getBoundingClientRect().width / 2 - selectedCenter);
    const farthestDistance = Math.abs(farthest.getBoundingClientRect().left + farthest.getBoundingClientRect().width / 2 - selectedCenter);
    return distance > farthestDistance ? card : farthest;
  }, null);

  cards.forEach((card) => {
    if (card === selectedCard) {
      card.classList.add('is-carousel-selected');
      return;
    }

    card.classList.add('is-carousel-unselected');
    if (card === leftmostUnselectedCard || card === farthestUnselectedCard) {
      card.classList.add('is-carousel-edge');
    }
  });

  updateBrowseCarouselIndicators(carouselCards, selectedCard);
}

function updateBrowseCarouselIndicators(carouselCards, selectedCard) {
  const indicators = document.getElementById('browsePopularIndicators');
  if (!indicators) return;

  const existingDots = Array.from(indicators.querySelectorAll('.browse-carousel-dot'));
  const indicatorsChanged = existingDots.length !== carouselCards.length ||
    existingDots.some((dot, index) => dot.dataset.uploadId !== carouselCards[index].dataset.uploadId);

  if (indicatorsChanged) {
    indicators.innerHTML = '';
    carouselCards.forEach((card, index) => {
      const title = card.querySelector('.title-card-title')?.textContent.trim() || `Title ${index + 1}`;
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'browse-carousel-dot';
      dot.dataset.carouselIndex = String(index);
      dot.dataset.uploadId = card.dataset.uploadId || '';
      dot.setAttribute('aria-label', `Show ${title}`);
      dot.setAttribute('aria-pressed', 'false');
      indicators.appendChild(dot);
    });
  }

  Array.from(indicators.querySelectorAll('.browse-carousel-dot')).forEach((dot, index) => {
    const isSelected = carouselCards[index] === selectedCard;
    dot.classList.toggle('is-active', isSelected);
    dot.setAttribute('aria-pressed', String(isSelected));
  });
}

function showGenrePage(sectionId, genre) {
  const sourceSection = document.getElementById(sectionId);
  const genrePageContainer = document.getElementById('genrePageContainer');
  const genrePageTitle = document.getElementById('genrePageTitle');
  if (!sourceSection || !genrePageContainer) return;

  genrePageContainer.innerHTML = '';
  sourceSection.querySelectorAll('.title-card').forEach((card) => {
    genrePageContainer.appendChild(card.cloneNode(true));
  });
  if (genrePageTitle) genrePageTitle.textContent = genre || 'Genre';
  attachRatingListeners(genrePageContainer);
  showPage('viewGenre');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyBrowseSort() {
  const browseTitlesContainer = document.getElementById('browseTitlesContainer');
  const browseSortSelect = document.getElementById('browseSortSelect');
  if (!browseTitlesContainer || !browseSortSelect) return;

  const cards = Array.from(browseTitlesContainer.querySelectorAll('.title-card'));
  const sortMode = browseSortSelect.value;

  cards.sort((firstCard, secondCard) => {
    if (sortMode === 'genre') {
      const firstGenre = firstCard.querySelector('.title-card-genre').textContent
        .replace(/^Genre:\s*/i, '').split(',')[0].trim();
      const secondGenre = secondCard.querySelector('.title-card-genre').textContent
        .replace(/^Genre:\s*/i, '').split(',')[0].trim();
      return firstGenre.localeCompare(secondGenre) ||
        firstCard.querySelector('.title-card-title').textContent.localeCompare(
          secondCard.querySelector('.title-card-title').textContent
        );
    }
    if (sortMode === 'alphabetical') {
      return firstCard.querySelector('.title-card-title').textContent.localeCompare(
        secondCard.querySelector('.title-card-title').textContent
      );
    }
    if (sortMode === 'newest') {
      return new Date(secondCard.dataset.date || 0) - new Date(firstCard.dataset.date || 0);
    }
    return Number(secondCard.dataset.ratings || 0) - Number(firstCard.dataset.ratings || 0) ||
      Number(secondCard.dataset.rating || 0) - Number(firstCard.dataset.rating || 0);
  });

  cards.forEach((card, index) => {
    card.style.display = index < 5 ? '' : 'none';
    browseTitlesContainer.appendChild(card);
  });
  updateBrowseCarouselCardStates(browseTitlesContainer);
}

async function loadPendingUploads() {
  if (!authState.isLoggedIn || !authState.currentUser) {
    alert('Please log in to view your pending submissions.');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/uploads?status=pending`, {
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });
    if (!response.ok) throw new Error('Unable to fetch pending submissions');
    const uploads = await response.json();
    if (!Array.isArray(uploads)) throw new Error('Unexpected pending-submission response');

    const pendingContainer = document.getElementById('pendingTitlesContainer');
    if (!pendingContainer) return;

    if (uploads.length === 0) {
      pendingContainer.innerHTML = '<p class="empty-state">No pending submissions. Upload a new title to get started!</p>';
      return;
    }

    const titleHTML = uploads
      .map(upload => `
        <div class="title-card" data-upload-id="${escapeHtml(upload.id)}">
          <div class="title-card-image-container">
            <img data-private-image="${API_URL}/uploads/${escapeHtml(upload.id)}/image" alt="${escapeHtml(upload.title)} cover" class="title-card-image" loading="lazy" decoding="async" onerror="handleTitleImageError(this)">
            <div class="title-card-top-stack">
              <span class="status-badge pending-badge">⏳ Pending</span>
              <div style="display: flex; gap: 8px;">
                <button class="title-card-edit-btn" data-upload-id="${escapeHtml(upload.id)}" onclick="handleEditPending(this, event)" aria-label="Edit submission" title="Edit">✏️</button>
                <button class="title-card-delete-btn" data-upload-id="${escapeHtml(upload.id)}" onclick="handleDeletePending(this, event)" aria-label="Delete submission" title="Delete">🗑️</button>
              </div>
            </div>
          </div>
          <div class="title-card-info">
            <h4 class="title-card-title">${escapeHtml(upload.title)}</h4>
            <p class="title-card-author">by ${escapeHtml(upload.author || upload.uploadedBy)}</p>
            <p class="title-card-synopsis">${escapeHtml(upload.synopsis || 'No synopsis available.')}</p>
            <p class="title-card-genre">Genre: ${escapeHtml(upload.genre || 'Unspecified')}</p>
          </div>
        </div>
      `)
      .join('');

    pendingContainer.innerHTML = titleHTML;
    pendingContainer.querySelectorAll('img[data-private-image]').forEach((image) => {
      loadPrivateImage(image, image.dataset.privateImage);
    });
  } catch (error) {
    console.error('Error loading pending uploads:', error);
    const pendingContainer = document.getElementById('pendingTitlesContainer');
    setContainerStatus(pendingContainer, 'Could not load pending submissions. Check your connection and try again.', loadPendingUploads);
  }
}

async function loadPublishQueue() {
  if (!authState.isLoggedIn || !authState.currentUser || !authState.currentUser.isAdmin) {
    alert('Admin access required.');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/uploads?status=pending`, {
      headers: { 'Authorization': `Bearer ${authState.token}` }
    });
    if (!response.ok) throw new Error('Unable to fetch pending submissions');
    const uploads = await response.json();
    if (!Array.isArray(uploads)) throw new Error('Unexpected pending-submission response');

    const publishContainer = document.getElementById('publishQueueContainer');
    if (!publishContainer) return;

    if (uploads.length === 0) {
      publishContainer.innerHTML = '<p class="empty-state">No pending submissions in the queue.</p>';
      return;
    }

    const titleHTML = uploads
      .map(upload => `
        <div class="title-card" data-upload-id="${escapeHtml(upload.id)}" role="group" tabindex="0" aria-label="Pending title ${escapeHtml(upload.title)}. Press Enter or Space to review." onclick="openTitleDetailsFromPublishQueue(this, event)" onkeydown="handleTitleCardKeydown(event, this)">
          <div class="title-card-image-container">
            <img data-private-image="${API_URL}/uploads/${escapeHtml(upload.id)}/image" alt="${escapeHtml(upload.title)} cover" class="title-card-image" loading="lazy" decoding="async" onerror="handleTitleImageError(this)">
            <div class="title-card-top-stack">
              <span class="status-badge pending-badge">⏳ Pending</span>
              <div style="display: flex; gap: 8px;">
                <button class="title-card-publish-btn" data-upload-id="${escapeHtml(upload.id)}" onclick="handlePublishListing(this, event)" aria-label="Publish submission" title="Publish">✅</button>
                <button class="title-card-reject-btn" data-upload-id="${escapeHtml(upload.id)}" onclick="handleRejectListing(this, event)" aria-label="Reject submission" title="Reject">❌</button>
              </div>
            </div>
          </div>
          <div class="title-card-info">
            <h4 class="title-card-title">${escapeHtml(upload.title)}</h4>
            <p class="title-card-author">by ${escapeHtml(upload.author || upload.uploadedBy)}</p>
            <p class="title-card-uploader" style="font-size: 12px; color: #888; margin-top: 4px;">Submitted by: ${escapeHtml(upload.uploadedBy)}</p>
            <p class="title-card-synopsis">${escapeHtml(upload.synopsis || 'No synopsis available.')}</p>
            <p class="title-card-genre">Genre: ${escapeHtml(upload.genre || 'Unspecified')}</p>
          </div>
        </div>
      `)
      .join('');

    publishContainer.innerHTML = titleHTML;
    publishContainer.querySelectorAll('img[data-private-image]').forEach((image) => {
      loadPrivateImage(image, image.dataset.privateImage);
    });
  } catch (error) {
    console.error('Error loading publish queue:', error);
    const publishContainer = document.getElementById('publishQueueContainer');
    setContainerStatus(publishContainer, 'Could not load pending submissions. Check your connection and try again.', loadPublishQueue);
  }
}

async function handlePublishListing(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');

  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}/publish`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      alert('Error: ' + (data.error || 'Could not publish'));
      return;
    }

    alert(`"${data.upload.title}" has been published!`);
    loadPublishQueue();
  } catch (error) {
    console.error('Publish error:', error);
    alert('Failed to publish this submission.');
  }
}

async function handleRejectListing(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');
  const card = button.closest('.title-card');
  const title = card.querySelector('.title-card-title').textContent;

  const confirm = window.confirm(`Reject "${title}"? This action cannot be undone.`);
  if (!confirm) return;

  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}/reject`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      alert('Error: ' + (data.error || 'Could not reject'));
      return;
    }

    alert(`"${title}" has been rejected and removed.`);
    loadPublishQueue();
  } catch (error) {
    console.error('Reject error:', error);
    alert('Failed to reject this submission.');
  }
}

async function handleEditPending(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');
  const card = button.closest('.title-card');
  
  const title = card.querySelector('.title-card-title').textContent;
  const author = card.querySelector('.title-card-author').textContent.replace('by ', '');
  const synopsis = card.querySelector('.title-card-synopsis').textContent;
  const genre = card.querySelector('.title-card-genre').textContent.replace('Genre: ', '');
  document.getElementById('comicTitleInput').value = title;
  document.getElementById('authorNameInput').value = author;
  document.getElementById('synopsisInput').value = synopsis;
  document.getElementById('genreInput').value = genre;
  document.getElementById('uploadTitleForm').setAttribute('data-edit-id', uploadId);
  const uploadSection = document.querySelector('.upload-section');
  if (uploadSection) {
    uploadSection.scrollIntoView({ behavior: 'smooth' });
  }

  alert('Form pre-filled with your submission. Update any fields and submit to save changes.');
}

async function handleDeletePending(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');
  const card = button.closest('.title-card');
  const title = card.querySelector('.title-card-title').textContent;

  const confirm = window.confirm(`Delete "${title}"? This action cannot be undone.`);
  if (!confirm) return;

  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      alert('Error: ' + (data.error || 'Could not delete'));
      return;
    }

    alert(`"${title}" has been deleted.`);
    loadPendingUploads();
  } catch (error) {
    console.error('Delete error:', error);
    alert('Failed to delete this submission.');
  }
}

async function handlePublishFromDetail(uploadId, title) {
  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}/publish`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      alert('Error: ' + (data.error || 'Could not publish'));
      return;
    }

    closeTitleDetailModal();
    alert(`"${title}" has been published!`);
    loadPublishQueue();
  } catch (error) {
    console.error('Publish error:', error);
    alert('Failed to publish this submission.');
  }
}

async function handleRejectFromDetail(uploadId, title) {
  const confirm = window.confirm(`Reject "${title}"? This action cannot be undone.`);
  if (!confirm) return;

  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}/reject`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      alert('Error: ' + (data.error || 'Could not reject'));
      return;
    }

    closeTitleDetailModal();
    alert(`"${title}" has been rejected and removed.`);
    loadPublishQueue();
  } catch (error) {
    console.error('Reject error:', error);
    alert('Failed to reject this submission.');
  }
}

function openDeleteConfirmModal(upload) {
  uploadPendingDelete = upload;
  const modal = document.getElementById('deleteConfirmModal');
  const message = document.getElementById('deleteConfirmMessage');

  if (modal && message) {
    message.textContent = `Delete "${upload.title}" permanently? This action cannot be undone.`;
    modal.classList.add('active');
  }
}

function closeDeleteConfirmModal() {
  const modal = document.getElementById('deleteConfirmModal');
  if (modal) {
    modal.classList.remove('active');
  }
  uploadPendingDelete = null;
}

async function confirmPermanentDelete() {
  if (!uploadPendingDelete) return;

  const uploadId = uploadPendingDelete.id;

  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${authState.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Delete failed');
    }

    closeDeleteConfirmModal();

    if (activeDetailUploadId === uploadId) {
      closeTitleDetailModal();
    }

    alert('Published card deleted permanently.');
    loadTitles();
  } catch (error) {
    console.error('Delete error:', error);
    alert('Unable to delete this card right now.');
  }
}

function confirmDeleteUpload(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');
  const upload = loadedUploads.find(item => item.id === uploadId);

  if (!upload) return;

  openDeleteConfirmModal(upload);
}

function openTitleDetailsFromCard(element, event) {
  const ratingCompact = event && event.target.closest('.title-card-rating-compact');
  const ratingExpanded = event && event.target.closest('.title-card-rating-expanded');
  const commentBtn = event && event.target.closest('.title-card-comment-btn');
  const deleteBtn = event && event.target.closest('.title-card-delete-btn');
  const bookmarkBtn = event && event.target.closest('.title-card-bookmark-btn');
  if (ratingCompact || ratingExpanded || commentBtn || deleteBtn || bookmarkBtn) return;

  const uploadId = element.getAttribute('data-upload-id');
  openTitleDetails(uploadId);
}

function openTitleDetailsFromPublishQueue(element, event) {
  const publishBtn = event && event.target.closest('.title-card-publish-btn');
  const rejectBtn = event && event.target.closest('.title-card-reject-btn');
  if (publishBtn || rejectBtn) return;

  const uploadId = element.getAttribute('data-upload-id');
  openTitleDetailsForPending(uploadId);
}

function openCommentSection(button, event) {
  event.stopPropagation();
  const uploadId = button.getAttribute('data-upload-id');
  openTitleDetails(uploadId, true);
}

function setDetailSynopsis(text) {
  const detailSynopsis = document.getElementById('detailTitleSynopsis');
  const toggleButton = document.getElementById('detailSynopsisToggleBtn');
  if (!detailSynopsis || !toggleButton) return;

  detailSynopsis.textContent = text;
  detailSynopsis.classList.remove('is-expanded');
  detailSynopsis.classList.add('is-collapsed');
  toggleButton.hidden = true;
  toggleButton.textContent = 'See more';
  toggleButton.setAttribute('aria-expanded', 'false');

  requestAnimationFrame(() => {
    const isOverflowing = detailSynopsis.scrollHeight > detailSynopsis.clientHeight + 1;
    toggleButton.hidden = !isOverflowing;
    if (!isOverflowing) detailSynopsis.classList.remove('is-collapsed');
  });
}

function openTitleDetails(uploadId, focusComments = false) {
  const upload = loadedUploads.find(item => item.id === uploadId);
  if (!upload) return;

  activeDetailUploadId = uploadId;
  const modal = document.getElementById('titleDetailModal');
  if (!modal) return;
  detailModalReturnFocus = document.activeElement;

  const detailImage = document.getElementById('detailTitleImage');
  const detailTitle = document.getElementById('detailTitleName');
  const detailAuthor = document.getElementById('detailTitleAuthor');
  const detailGenre = document.getElementById('detailTitleGenre');
  const detailRating = document.getElementById('detailTitleRating');
  const detailDeleteBtn = document.getElementById('detailDeleteBtn');
  const detailBookmarkBtn = document.getElementById('detailBookmarkBtn');
  const detailReportBtn = document.getElementById('detailReportBtn');
  const commentsSection = document.getElementById('detailCommentsSection');

  activeDetailUploadStatus = null;
  if (detailImage) {
    resetTitleImage(detailImage);
    detailImage.alt = `${upload.title || 'Title'} cover`;
    detailImage.onerror = () => handleTitleImageError(detailImage);
    detailImage.src = `${API_URL}/uploads/${upload.id}/image`;
  }
  if (detailTitle) detailTitle.textContent = upload.title || 'Untitled';
  if (detailAuthor) detailAuthor.textContent = `by ${upload.author || upload.uploadedBy || 'Unknown author'}`;
  if (detailGenre) detailGenre.textContent = `Genre: ${upload.genre || 'Unspecified'}`;
  setDetailSynopsis(upload.synopsis || 'No synopsis available for this title yet.');
  if (detailRating) detailRating.textContent = `⭐${upload.avgRating || 0}`;
  if (detailDeleteBtn) {
    const isAdmin = authState.isLoggedIn && authState.currentUser && authState.currentUser.isAdmin;
    detailDeleteBtn.style.display = isAdmin ? 'flex' : 'none';
    detailDeleteBtn.setAttribute('data-upload-id', upload.id);
    detailDeleteBtn.onclick = (event) => {
      event.stopPropagation();
      confirmDeleteUpload(detailDeleteBtn, event);
    };
  }
  if (detailBookmarkBtn) {
    detailBookmarkBtn.style.display = '';
    detailBookmarkBtn.setAttribute('data-upload-id', upload.id);
    detailBookmarkBtn.onclick = (event) => {
      event.stopPropagation();
      toggleBookmark(upload.id, event);
    };
    syncDetailBookmarkButton();
  }
  if (detailReportBtn) detailReportBtn.style.display = '';

  renderComments(uploadId);
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
  document.getElementById('closeTitleDetailModalBtn')?.focus();

  if (focusComments && commentsSection) {
    setTimeout(() => {
      commentsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('commentInput')?.focus();
    }, 120);
  }
}

function openTitleDetailsForPending(uploadId) {
  detailModalReturnFocus = document.activeElement;
  fetch(`${API_URL}/uploads?status=pending`, {
    headers: { 'Authorization': `Bearer ${authState.token}` }
  })
    .then(async (response) => {
      const uploads = await response.json();
      if (!response.ok) throw new Error(uploads.error || 'Unable to load pending submissions');
      if (!Array.isArray(uploads)) throw new Error('Unexpected pending-submission response');
      return uploads;
    })
    .then(uploads => {
      const upload = uploads.find(item => item.id === uploadId);
      if (!upload) {
        alert('Submission not found.');
        return;
      }

      activeDetailUploadId = uploadId;
      activeDetailUploadStatus = 'pending';
      const modal = document.getElementById('titleDetailModal');
      if (!modal) return;

      const detailImage = document.getElementById('detailTitleImage');
      const detailTitle = document.getElementById('detailTitleName');
      const detailAuthor = document.getElementById('detailTitleAuthor');
      const detailGenre = document.getElementById('detailTitleGenre');
      const detailRating = document.getElementById('detailTitleRating');
      const detailDeleteBtn = document.getElementById('detailDeleteBtn');
      const detailBookmarkBtn = document.getElementById('detailBookmarkBtn');
      const detailReportBtn = document.getElementById('detailReportBtn');
      const commentsSection = document.getElementById('detailCommentsSection');
      const detailAdminActions = document.getElementById('detailAdminActions');
      const detailPublishBtn = document.getElementById('detailPublishBtn');
      const detailRejectBtn = document.getElementById('detailRejectBtn');

      if (detailImage) {
        resetTitleImage(detailImage);
        detailImage.alt = `${upload.title || 'Title'} cover`;
        loadPrivateImage(detailImage, `${API_URL}/uploads/${upload.id}/image`);
      }
      if (detailTitle) detailTitle.textContent = upload.title || 'Untitled';
      if (detailAuthor) detailAuthor.textContent = `by ${upload.author || upload.uploadedBy || 'Unknown author'}`;
      if (detailGenre) detailGenre.textContent = `Genre: ${upload.genre || 'Unspecified'}`;
      setDetailSynopsis(upload.synopsis || 'No synopsis available for this title yet.');
      if (detailRating) detailRating.textContent = `⏳ Pending Review`;
      if (detailDeleteBtn) detailDeleteBtn.style.display = 'none';
      if (detailBookmarkBtn) detailBookmarkBtn.style.display = 'none';
      if (detailReportBtn) detailReportBtn.style.display = 'none';
      if (commentsSection) commentsSection.style.display = 'none';
      if (detailAdminActions) {
        detailAdminActions.style.display = 'flex';
      }

      if (detailPublishBtn) {
        detailPublishBtn.setAttribute('data-upload-id', uploadId);
        detailPublishBtn.onclick = (event) => {
          event.stopPropagation();
          handlePublishFromDetail(uploadId, upload.title);
        };
      }
      
      if (detailRejectBtn) {
        detailRejectBtn.setAttribute('data-upload-id', uploadId);
        detailRejectBtn.onclick = (event) => {
          event.stopPropagation();
          handleRejectFromDetail(uploadId, upload.title);
        };
      }

      modal.classList.add('active');
      modal.setAttribute('aria-hidden', 'false');
      document.getElementById('closeTitleDetailModalBtn')?.focus();
    })
    .catch(error => {
      console.error('Error loading pending upload:', error);
      alert(error.message || 'Error loading submission details.');
    });
}

function closeTitleDetailModal() {
  const modal = document.getElementById('titleDetailModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
  }
  activeDetailUploadStatus = null;
  document.getElementById('detailReportBtn')?.style.removeProperty('display');
  const commentsSection = document.getElementById('detailCommentsSection');
  const detailAdminActions = document.getElementById('detailAdminActions');
  
  if (commentsSection) commentsSection.style.display = 'block';
  if (detailAdminActions) detailAdminActions.style.display = 'none';
  if (detailModalReturnFocus && detailModalReturnFocus.isConnected) detailModalReturnFocus.focus();
  detailModalReturnFocus = null;
}

async function renderComments(uploadId) {
  const list = document.getElementById('detailCommentsList');
  if (!list) return;

  list.setAttribute('aria-busy', 'true');
  list.innerHTML = '<p class="empty-comments">Loading comments...</p>';
  let comments;
  try {
    const response = await fetch(`${API_URL}/uploads/${uploadId}/comments`);
    if (!response.ok) throw new Error('Failed to load comments');
    comments = await response.json();
  } catch (error) {
    console.error('Error loading comments:', error);
    list.innerHTML = '<p class="empty-comments">Comments could not be loaded.</p>';
    list.setAttribute('aria-busy', 'false');
    return;
  }

  list.setAttribute('aria-busy', 'false');
  if (!comments.length) {
    list.innerHTML = '<p class="empty-comments">No comments yet. Be the first to leave one.</p>';
    return;
  }

  list.innerHTML = comments.map(comment => {
    const profilePic = comment.profilePicture
      ? `<img src="${escapeHtml(comment.profilePicture)}" alt="${escapeHtml(comment.user)}" class="comment-user-pic">`
      : '<div class="comment-user-pic-empty">👤</div>';
    return `
      <div class="comment-item">
        <div class="comment-user-header">
          ${profilePic}
          <div class="comment-user">${escapeHtml(comment.user || 'Guest')}</div>
          <button type="button" class="comment-report-btn" data-comment-id="${escapeHtml(comment._id)}" aria-label="Report comment by ${escapeHtml(comment.user || 'Guest')}">Report</button>
        </div>
        <div class="comment-text">${escapeHtml(comment.text)}</div>
      </div>
    `;
  }).join('');
}

function openReportForm(targetType, targetId) {
  if (!authState.isLoggedIn || !authState.token) {
    showNotification('Sign in to report content.', 'error');
    openAuthModal(false);
    return;
  }
  if (!['title', 'comment'].includes(targetType) || !targetId) return;

  const modal = document.getElementById('reportModal');
  const form = document.getElementById('reportForm');
  if (!modal || !form) return;

  activeReportTarget = { targetType, targetId };
  reportModalReturnFocus = document.activeElement;
  form.reset();
  const heading = document.getElementById('reportModalTitle');
  if (heading) heading.textContent = targetType === 'comment' ? 'Report comment' : 'Report title';
  setRequestStatus(document.getElementById('reportFormStatus'), '');
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
  document.getElementById('reportReason')?.focus();
}

function closeReportModal() {
  const modal = document.getElementById('reportModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
  }
  document.getElementById('reportForm')?.reset();
  setRequestStatus(document.getElementById('reportFormStatus'), '');
  activeReportTarget = null;
  if (reportModalReturnFocus && reportModalReturnFocus.isConnected) reportModalReturnFocus.focus();
  reportModalReturnFocus = null;
}

async function handleReportSubmit(event) {
  event.preventDefault();
  if (!activeReportTarget || !authState.token) return;

  const submitButton = document.getElementById('submitReportBtn');
  const status = document.getElementById('reportFormStatus');
  if (submitButton) submitButton.disabled = true;
  setRequestStatus(status, 'Submitting report...');

  try {
    const response = await fetch(`${API_URL}/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authState.token}`
      },
      body: JSON.stringify({
        ...activeReportTarget,
        reason: document.getElementById('reportReason').value,
        details: document.getElementById('reportDetails').value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to submit report');

    closeReportModal();
    showNotification('Thank you. Your report was sent to the moderation team.', 'success');
  } catch (error) {
    console.error('Error submitting report:', error);
    setRequestStatus(status, error.message || 'Unable to submit report. Try again.');
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}

async function loadReports() {
  const container = document.getElementById('reportsQueueContainer');
  const status = document.getElementById('reportsQueueStatus');
  if (!container || !status) return;

  setRequestStatus(status, 'Loading reports...');
  try {
    const response = await fetch(`${API_URL}/reports`, {
      headers: { Authorization: `Bearer ${authState.token}` }
    });
    const reports = await response.json();
    if (!response.ok) throw new Error(reports.error || 'Unable to load reports');
    if (!Array.isArray(reports)) throw new Error('Unexpected reports response');

    setRequestStatus(status, '');
    if (!reports.length) {
      container.innerHTML = '<p class="empty-state">No open reports.</p>';
      return;
    }

    const reasonLabels = {
      inappropriate: 'Inappropriate content',
      spam: 'Spam or misleading',
      copyright: 'Copyright concern',
      other: 'Other'
    };
    container.innerHTML = reports.map((report) => {
      const date = new Date(report.createdAt);
      const dateLabel = Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
      const reportedContent = report.targetType === 'comment'
        ? `<p><strong>Comment by ${escapeHtml(report.targetAuthor || 'Guest')}</strong></p><p class="report-target-text">${escapeHtml(report.targetText || 'Comment unavailable')}</p>`
        : '<p class="report-target-text">Title listing</p>';
      return `
        <article class="report-card">
          <div class="report-card-heading">
            <h4>${escapeHtml(report.title || 'Unavailable title')}</h4>
            <span>${report.targetType === 'comment' ? 'Comment' : 'Title'}</span>
          </div>
          ${reportedContent}
          <p><strong>Reason:</strong> ${escapeHtml(reasonLabels[report.reason] || 'Other')}</p>
          ${report.details ? `<p><strong>Details:</strong> ${escapeHtml(report.details)}</p>` : ''}
          <p class="report-metadata">Reported by ${escapeHtml(report.reporterName || 'User')}${dateLabel ? ` - ${escapeHtml(dateLabel)}` : ''}</p>
          <div class="report-actions">
            <button type="button" data-report-action="dismiss" data-report-id="${escapeHtml(report.id)}">Dismiss</button>
            <button type="button" class="report-remove-btn" data-report-action="remove" data-report-id="${escapeHtml(report.id)}" data-target-type="${escapeHtml(report.targetType)}" data-target-id="${escapeHtml(report.targetId)}">Remove content</button>
          </div>
        </article>
      `;
    }).join('');
  } catch (error) {
    console.error('Error loading reports:', error);
    setRequestStatus(status, error.message || 'Could not load reports.', loadReports);
  }
}

async function handleReportQueueAction(event) {
  const button = event.target.closest('button[data-report-action]');
  if (!button) return;

  const reportId = button.dataset.reportId;
  const action = button.dataset.reportAction;
  let status = 'dismissed';
  if (action === 'remove') {
    const targetType = button.dataset.targetType;
    const targetId = button.dataset.targetId;
    const contentName = targetType === 'comment' ? 'comment' : 'title listing';
    if (!window.confirm(`Remove this ${contentName}? This cannot be undone.`)) return;

    try {
      const deleteResponse = await fetch(
        `${API_URL}/${targetType === 'comment' ? 'comments' : 'uploads'}/${encodeURIComponent(targetId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${authState.token}` } }
      );
      const deleteData = await deleteResponse.json();
      if (!deleteResponse.ok) throw new Error(deleteData.error || `Unable to remove ${contentName}`);
      status = 'actioned';
    } catch (error) {
      console.error('Error removing reported content:', error);
      showNotification(error.message || `Unable to remove ${contentName}.`, 'error');
      return;
    }
  }

  try {
    const response = await fetch(`${API_URL}/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authState.token}`
      },
      body: JSON.stringify({ status })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to update report');

    showNotification(status === 'actioned' ? 'Reported content removed.' : 'Report dismissed.', 'success');
    await loadReports();
    if (button.dataset.targetType === 'title') await loadTitles();
    if (activeDetailUploadId &&
        document.getElementById('titleDetailModal')?.classList.contains('active') &&
        button.dataset.targetType === 'comment') {
      await renderComments(activeDetailUploadId);
    }
  } catch (error) {
    console.error('Error updating report:', error);
    showNotification(error.message || 'Unable to update report.', 'error');
    await loadReports();
  }
}

async function handleCommentSubmit(event) {
  event.preventDefault();
  if (!activeDetailUploadId) return;

  const input = document.getElementById('commentInput');
  const text = input.value.trim();
  if (!text) return;

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authState.token) headers.Authorization = `Bearer ${authState.token}`;
    const response = await fetch(`${API_URL}/uploads/${activeDetailUploadId}/comments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to save comment');
    await renderComments(activeDetailUploadId);
    input.value = '';
  } catch (error) {
    console.error('Error saving comment:', error);
    showNotification(error.message || 'Comment could not be saved.', 'error');
  }
}

async function expandRating(element, event) {
  event.stopPropagation();
  const uploadId = element.getAttribute('data-upload-id');
  const card = element.closest('.title-card');
  
  card.querySelector('.title-card-rating-compact').style.display = 'none';
  card.querySelector('.title-card-rating-expanded').style.display = 'block';
  if (authState.isLoggedIn && authState.token) {
    try {
      const response = await fetch(`${API_URL}/ratings/${uploadId}`, {
        headers: {
          'Authorization': `Bearer ${authState.token}`
        }
      });
      const data = await response.json();
      const userRating = data.rating || 0;
      const starsContainer = card.querySelector('.stars');
      starsContainer.querySelectorAll('.star').forEach(star => {
        const starRating = parseInt(star.getAttribute('data-rating'));
        star.style.color = starRating <= userRating ? '#ffd700' : '#aaa';
      });
    } catch (error) {
      console.error('Error loading user rating:', error);
    }
  }
}

function collapseRating(element, event) {
  event.stopPropagation();
  const card = element.closest('.title-card');
  
  card.querySelector('.title-card-rating-compact').style.display = 'block';
  card.querySelector('.title-card-rating-expanded').style.display = 'none';
}

function attachRatingListeners(container) {
  const stars = container.querySelectorAll('.star');
  stars.forEach(star => {
    star.addEventListener('click', async (e) => {
      const rating = parseInt(e.target.getAttribute('data-rating'));
      const uploadId = e.target.closest('.stars').getAttribute('data-upload-id');
      if (!authState.isLoggedIn || !authState.token) {
        alert('Please sign in to rate titles');
        return;
      }

      try {
        const response = await fetch(API_URL + '/ratings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authState.token}`
          },
          body: JSON.stringify({ uploadId, rating })
        });

        if (!response.ok) {
          throw new Error('Failed to save rating');
        }

        const result = await response.json();
        const compactRating = container.querySelector(`[data-upload-id="${uploadId}"] .rating-display`);
        if (compactRating) {
          compactRating.textContent = `⭐${result.avgRating}`;
        }
        const starsContainer = e.target.closest('.stars');
        starsContainer.querySelectorAll('.star').forEach(s => {
          const starRating = parseInt(s.getAttribute('data-rating'));
          s.style.color = starRating <= rating ? '#ffd700' : '#aaa';
        });
      } catch (error) {
        console.error('Error saving rating:', error);
        alert('Error saving rating');
      }
    });
    star.addEventListener('mouseenter', (e) => {
      const rating = parseInt(e.target.getAttribute('data-rating'));
      const starsContainer = e.target.closest('.stars');
      starsContainer.querySelectorAll('.star').forEach(s => {
        const starRating = parseInt(s.getAttribute('data-rating'));
        s.style.color = starRating <= rating ? '#ffd700' : '#aaa';
      });
    });

    star.addEventListener('mouseleave', async (e) => {
      const starsContainer = e.target.closest('.stars');
      const uploadId = starsContainer.getAttribute('data-upload-id');
      if (authState.isLoggedIn && authState.token) {
        try {
          const response = await fetch(`${API_URL}/ratings/${uploadId}`, {
            headers: {
              'Authorization': `Bearer ${authState.token}`
            }
          });
          const data = await response.json();
          const savedRating = data.rating || 0;

          starsContainer.querySelectorAll('.star').forEach(s => {
            const starRating = parseInt(s.getAttribute('data-rating'));
            s.style.color = starRating <= savedRating ? '#ffd700' : '#aaa';
          });
        } catch (error) {
          console.error('Error fetching rating:', error);
        }
      } else {
        starsContainer.querySelectorAll('.star').forEach(s => {
          s.style.color = '#aaa';
        });
      }
    });
  });
}

async function loadProfileDropdown() {
  try {
    const response = await fetch(`${API_URL}/profile`, {
      headers: { 'Authorization': `Bearer ${authState.token}` }
    });

    if (!response.ok) {
      throw new Error('Failed to load profile');
    }

    const profile = await response.json();
    const dropdownUserName = document.getElementById('dropdownUserName');
    const dropdownUserEmail = document.getElementById('dropdownUserEmail');
    const dropdownProfilePic = document.getElementById('dropdownProfilePic');
    const dropdownProfileEmpty = document.getElementById('dropdownProfileEmpty');
    const navProfileMiniPic = document.getElementById('navProfileMiniPic');
    const navProfileMiniPlaceholder = document.getElementById('navProfileMiniPlaceholder');

    if (dropdownUserName) dropdownUserName.textContent = profile.username || profile.name;
    if (dropdownUserEmail) dropdownUserEmail.textContent = profile.username;
    if (profile.profilePicture) {
      if (dropdownProfilePic) {
        dropdownProfilePic.src = profile.profilePicture;
        dropdownProfilePic.style.display = 'block';
      }
      if (dropdownProfileEmpty) dropdownProfileEmpty.style.display = 'none';
      
      if (navProfileMiniPic) {
        navProfileMiniPic.src = profile.profilePicture;
        navProfileMiniPic.style.display = 'block';
      }
      if (navProfileMiniPlaceholder) navProfileMiniPlaceholder.style.display = 'none';
    } else {
      if (dropdownProfilePic) dropdownProfilePic.style.display = 'none';
      if (dropdownProfileEmpty) dropdownProfileEmpty.style.display = 'block';
      
      if (navProfileMiniPic) navProfileMiniPic.style.display = 'none';
      if (navProfileMiniPlaceholder) navProfileMiniPlaceholder.style.display = 'block';
    }
  } catch (error) {
    console.error('Error loading profile dropdown:', error);
  }
}

async function loadUserProfile() {
  try {
    const response = await fetch(`${API_URL}/profile`, {
      headers: { 'Authorization': `Bearer ${authState.token}` }
    });

    if (!response.ok) {
      throw new Error('Failed to load profile');
    }

    const profile = await response.json();
    const nameInput = document.getElementById('profileNameInput');
    const emailDisplay = document.getElementById('profileEmailDisplay');
    const aboutMeInput = document.getElementById('profileAboutMeInput');
    const profilePictureImg = document.getElementById('profilePictureImg');
    const profilePictureEmpty = document.getElementById('profilePictureEmpty');
    const charCount = document.getElementById('charCount');

    if (nameInput) nameInput.value = profile.name || '';
    if (emailDisplay) emailDisplay.value = profile.username || '';
    if (aboutMeInput) {
      aboutMeInput.value = profile.aboutMe || '';
      if (charCount) charCount.textContent = `${profile.aboutMe?.length || 0}/300`;
    }
    if (profile.profilePicture) {
      if (profilePictureImg) {
        profilePictureImg.src = profile.profilePicture;
        profilePictureImg.style.display = 'block';
      }
      if (profilePictureEmpty) profilePictureEmpty.style.display = 'none';
    } else {
      if (profilePictureImg) profilePictureImg.style.display = 'none';
      if (profilePictureEmpty) profilePictureEmpty.style.display = 'block';
    }
    const profileMessage = document.getElementById('profileMessage');
    if (profileMessage) profileMessage.style.display = 'none';
  } catch (error) {
    console.error('Error loading profile:', error);
    alert('Error loading profile');
  }
}

async function handleProfilePictureChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
    alert('Please select a PNG, JPEG, GIF, or WebP image');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    alert('Image must be smaller than 5MB');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (e) => {
    const base64Data = e.target.result;

    try {
      const response = await fetch(`${API_URL}/profile`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${authState.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          profilePicture: base64Data
        })
      });

      if (!response.ok) {
        throw new Error('Failed to upload picture');
      }
      const profilePictureImg = document.getElementById('profilePictureImg');
      const profilePictureEmpty = document.getElementById('profilePictureEmpty');
      
      if (profilePictureImg) {
        profilePictureImg.src = base64Data;
        profilePictureImg.style.display = 'block';
      }
      if (profilePictureEmpty) profilePictureEmpty.style.display = 'none';

      showProfileMessage('✅ Profile picture updated!', 'success');
      document.getElementById('profilePictureInput').value = '';
    } catch (error) {
      console.error('Error uploading picture:', error);
      showProfileMessage('❌ Error uploading picture', 'error');
    }
  };

  reader.readAsDataURL(file);
}

async function handleProfileSave() {
  try {
    const nameInput = document.getElementById('profileNameInput');
    const aboutMeInput = document.getElementById('profileAboutMeInput');

    const name = nameInput.value.trim();
    const aboutMe = aboutMeInput.value.trim();
    if (!name) {
      showProfileMessage('❌ Please enter your name', 'error');
      return;
    }

    if (aboutMe.length > 300) {
      showProfileMessage('❌ About Me must be 300 characters or less', 'error');
      return;
    }

    const response = await fetch(`${API_URL}/profile`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${authState.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name,
        aboutMe
      })
    });

    if (!response.ok) {
      throw new Error('Failed to save profile');
    }

    const updated = await response.json();
    showProfileMessage('✅ Profile saved successfully!', 'success');
    if (authState.currentUser) {
      authState.currentUser.name = updated.name;
    }
  } catch (error) {
    console.error('Error saving profile:', error);
    showProfileMessage('❌ Error saving profile', 'error');
  }
}

function showProfileMessage(message, type) {
  const profileMessage = document.getElementById('profileMessage');
  if (!profileMessage) return;

  profileMessage.textContent = message;
  profileMessage.style.display = 'block';
  if (type === 'success') {
    profileMessage.style.backgroundColor = 'rgba(34, 197, 94, 0.2)';
    profileMessage.style.borderLeft = '4px solid rgba(34, 197, 94, 0.8)';
    profileMessage.style.color = '#86efac';
  } else if (type === 'error') {
    profileMessage.style.backgroundColor = 'rgba(239, 68, 68, 0.2)';
    profileMessage.style.borderLeft = '4px solid rgba(239, 68, 68, 0.8)';
    profileMessage.style.color = '#fca5a5';
  }
  setTimeout(() => {
    profileMessage.style.display = 'none';
  }, 4000);
}

function showNotification(message, type = 'info', title = '') {
  const notificationToast = document.getElementById('notificationToast');
  const notificationMessage = document.getElementById('notificationMessage');
  const notificationTitle = document.getElementById('notificationTitle');
  const notificationClose = document.getElementById('notificationClose');
  
  if (!notificationToast) return;
  
  notificationMessage.textContent = message;
  if (notificationTitle) {
    notificationTitle.textContent = title;
    notificationTitle.style.display = title ? 'block' : 'none';
  }
  notificationToast.className = `notification-toast notification-${type}`;
  notificationToast.style.display = 'block';
  
  if (notificationClose) {
    notificationClose.onclick = () => {
      notificationToast.style.display = 'none';
      if (notificationTimeout) {
        clearTimeout(notificationTimeout);
        notificationTimeout = null;
      }
    };
  }
  if (notificationTimeout) clearTimeout(notificationTimeout);
  notificationTimeout = setTimeout(() => {
    notificationToast.style.display = 'none';
    notificationTimeout = null;
  }, 4000);
}

function initializeApp() {
  loadTitles();
  const authModal = document.getElementById('authModal');
  const verifyModal = document.getElementById('verifyModal');
  
  if (authModal) authModal.classList.remove('active');
  if (verifyModal) verifyModal.classList.remove('active');
  if (!authState.isLoggedIn) {
    const uploadSection = document.querySelector('.upload-section');
    if (uploadSection) {
      uploadSection.style.display = 'none';
    }
  }

  console.log('🚀 Comicary app initialized');
  console.log('📡 API URL: ' + API_URL);
}
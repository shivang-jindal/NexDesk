// views/auth.js — Login/Register views
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const logoMark = `
  <div class="w-12 h-12 mx-auto mb-4 rounded-xl bg-primary-600 flex items-center justify-center" aria-hidden="true">
    <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/></svg>
  </div>
`;

const fieldClass = 'w-full px-3 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900/40 text-slate-900 dark:text-white placeholder-slate-400 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition-shadow';
const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';
const primaryBtnClass = 'w-full py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:hover:bg-primary-600';

export async function renderLogin(container) {
  container.innerHTML = `
    <div class="min-h-[calc(100vh-8rem)] flex items-center justify-center py-8 px-2">
      <div class="w-full max-w-[400px]">
        <div class="text-center mb-6">
          ${logoMark}
          <h2 class="text-xl font-semibold text-slate-900 dark:text-white">Welcome to NexDesk</h2>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Sign in to your personal AI workspace</p>
        </div>

        <div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-sm">
          <form id="login-form" class="space-y-4">
            <div>
              <label for="login-name" class="${labelClass}">Username</label>
              <input id="login-name" type="text" name="name" required autocomplete="username" class="${fieldClass}">
            </div>
            <div>
              <label for="login-password" class="${labelClass}">Password</label>
              <input id="login-password" type="password" name="password" required autocomplete="current-password" class="${fieldClass}">
            </div>
            <button type="submit" class="${primaryBtnClass}">Sign In</button>
          </form>

          <p class="text-center text-[13px] text-slate-500 dark:text-slate-400 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
            Don't have an account? <button id="switch-to-register" class="text-primary-600 dark:text-primary-400 hover:underline font-medium">Create one</button>
          </p>
        </div>
      </div>
    </div>
  `;

  bindLoginEvents();
}

export async function renderRegister(container) {
  container.innerHTML = `
    <div class="min-h-[calc(100vh-8rem)] flex items-center justify-center py-8 px-2">
      <div class="w-full max-w-[400px]">
        <div class="text-center mb-6">
          ${logoMark}
          <h2 class="text-xl font-semibold text-slate-900 dark:text-white">Create your account</h2>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Start building your AI-powered workspace</p>
        </div>

        <div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-sm">
          <form id="register-form" class="space-y-4">
            <div>
              <label for="register-name" class="${labelClass}">Username</label>
              <input id="register-name" type="text" name="name" required minlength="2" autocomplete="username" class="${fieldClass}" placeholder="Your name">
            </div>
            <div>
              <label for="register-password" class="${labelClass}">Password</label>
              <input id="register-password" type="password" name="password" required minlength="8" autocomplete="new-password" aria-describedby="register-password-hint" class="${fieldClass}" placeholder="At least 8 characters">
              <p id="register-password-hint" class="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">Use at least 8 characters.</p>
            </div>
            <button type="submit" class="${primaryBtnClass}">Create Account</button>
          </form>

          <p class="text-center text-[13px] text-slate-500 dark:text-slate-400 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
            Already have an account? <button id="switch-to-login" class="text-primary-600 dark:text-primary-400 hover:underline font-medium">Sign in</button>
          </p>
        </div>
      </div>
    </div>
  `;

  bindRegisterEvents();
}

function bindLoginEvents() {
  const form = document.getElementById('login-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = fd.get('name');
    const password = fd.get('password');
    
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';
    
    try {
      const result = await api.login(name, password);
      api.setSession(result.sessionId);
      toast.success('Welcome back!');
      window.location.hash = 'dashboard';
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });

  document.getElementById('switch-to-register')?.addEventListener('click', (e) => {
    e.preventDefault();
    window.location.hash = 'register';
  });
}

function bindRegisterEvents() {
  const form = document.getElementById('register-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = fd.get('name');
    const password = fd.get('password');
    
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating...';
    
    try {
      const result = await api.register(name, password);
      api.setSession(result.sessionId);
      toast.success('Account created!');
      window.location.hash = 'dashboard';
    } catch (err) {
      toast.error(err.message || 'Registration failed');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  });

  document.getElementById('switch-to-login')?.addEventListener('click', (e) => {
    e.preventDefault();
    window.location.hash = 'login';
  });
}

// Vault unlock modal
export function openVaultUnlockModal(onSuccess) {
  const formHtml = `
    <form id="vault-unlock-form" class="space-y-4">
      <p class="text-sm text-slate-600 dark:text-slate-300">Enter your master password to unlock the vault.</p>
      <div>
        <label for="vault-master-password" class="${labelClass}">Master Password</label>
        <input id="vault-master-password" type="password" name="password" required autocomplete="off" class="${fieldClass}">
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Unlock</button>
      </div>
    </form>
  `;

  const { close } = Modal.open(formHtml, { title: 'Unlock Vault', size: 'md' });
  
  setTimeout(() => {
    const form = document.getElementById('vault-unlock-form');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = form.querySelector('input[name="password"]').value;
      
      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Unlocking...';
      
      try {
        await api.unlockVault(password);
        api.setMasterPassword(password);
        toast.success('Vault unlocked');
        close();
        if (onSuccess) onSuccess();
      } catch (err) {
        toast.error(err.message || 'Incorrect password');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock';
      }
    });
  }, 0);
}

// Vault lock function
export async function lockVault() {
  try {
    await api.lockVault();
    api.clearMasterPassword();
    toast.info('Vault locked');
  } catch (err) {
    toast.error('Failed to lock vault');
  }
}

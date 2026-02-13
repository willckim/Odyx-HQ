import { RELAY_URL, API } from '../shared/constants';

interface TokenPair {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix ms
}

interface AuthStatus {
  authenticated: boolean;
  user_id?: string;
  tier?: string;
}

const STORAGE_KEY = 'odyx_auth';

export class AuthManager {
  private refreshing: Promise<boolean> | null = null;

  async getAccessToken(): Promise<string | null> {
    const tokens = await this.getTokens();
    if (!tokens) return null;

    // Check if token is about to expire (within 5 minutes)
    if (Date.now() > tokens.expires_at - 300_000) {
      const refreshed = await this.refreshToken();
      if (!refreshed) return null;
      const updated = await this.getTokens();
      return updated?.access_token ?? null;
    }

    return tokens.access_token;
  }

  async refreshToken(): Promise<boolean> {
    // Prevent concurrent refresh attempts
    if (this.refreshing) return this.refreshing;

    this.refreshing = this.doRefresh();
    try {
      return await this.refreshing;
    } finally {
      this.refreshing = null;
    }
  }

  async storeTokens(accessToken: string, refreshToken: string, expiresIn: number): Promise<void> {
    const tokens: TokenPair = {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: Date.now() + expiresIn * 1000,
    };

    await chrome.storage.session.set({ [STORAGE_KEY]: tokens });
  }

  async logout(): Promise<void> {
    const tokens = await this.getTokens();

    // Notify relay to revoke sessions
    if (tokens?.access_token) {
      try {
        await fetch(`${RELAY_URL}${API.AUTH_LOGOUT}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${tokens.access_token}`,
            'Content-Type': 'application/json',
          },
        });
      } catch {
        // Best effort - continue with local cleanup
      }
    }

    await chrome.storage.session.remove(STORAGE_KEY);
  }

  async getStatus(): Promise<AuthStatus> {
    const token = await this.getAccessToken();
    if (!token) return { authenticated: false };

    // Decode JWT claims (no validation - relay validates)
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return {
        authenticated: true,
        user_id: payload.sub,
        tier: payload.tier,
      };
    } catch {
      return { authenticated: false };
    }
  }

  private async getTokens(): Promise<TokenPair | null> {
    const result = await chrome.storage.session.get(STORAGE_KEY);
    return (result[STORAGE_KEY] as TokenPair) ?? null;
  }

  private async doRefresh(): Promise<boolean> {
    const tokens = await this.getTokens();
    if (!tokens?.refresh_token) return false;

    try {
      const response = await fetch(`${RELAY_URL}${API.AUTH_REFRESH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: tokens.refresh_token }),
      });

      if (!response.ok) {
        await this.logout();
        return false;
      }

      const data = await response.json() as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
      };

      await this.storeTokens(data.access_token, data.refresh_token, data.expires_in);
      return true;
    } catch {
      return false;
    }
  }
}

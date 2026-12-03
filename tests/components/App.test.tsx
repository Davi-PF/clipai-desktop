import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { App } from '@/App';
import type { AppInfo } from '@/types/ipc';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('Diagnostic App screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders CLIPAÍ DESKTOP branding, BETA badge, visual tokens, and live IPC response', async () => {
    const payload: AppInfo = {
      name: 'CLIPAÍ Desktop',
      version: '0.1.0',
      os: 'windows',
      arch: 'x86_64',
      status: 'ready',
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'CLIPAÍ DESKTOP' })).toBeInTheDocument();
    expect(screen.getByText('BETA')).toBeInTheDocument();
    expect(screen.getByText(/#061C2C/)).toBeInTheDocument();
    expect(screen.getByText(/#2EB886/)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    });

    expect(screen.getByText('windows / x86_64')).toBeInTheDocument();
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('refreshes diagnostics when the user clicks Atualizar diagnóstico', async () => {
    const user = userEvent.setup();
    mockedInvoke
      .mockResolvedValueOnce({
        name: 'CLIPAÍ Desktop',
        version: '0.1.0',
        os: 'windows',
        arch: 'x86_64',
        status: 'ready',
      })
      .mockResolvedValueOnce({
        name: 'CLIPAÍ Desktop',
        version: '0.1.1',
        os: 'windows',
        arch: 'x86_64',
        status: 'ready',
      });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /atualizar diagnóstico/i }));

    await waitFor(() => {
      expect(screen.getByText('v0.1.1')).toBeInTheDocument();
    });
    expect(mockedInvoke).toHaveBeenCalledTimes(2);
  });

  it('shows a PT-BR alert when the Rust IPC command fails', async () => {
    mockedInvoke.mockRejectedValueOnce(new Error('bridge error'));

    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/não foi possível consultar o comando get_app_info/i);
    expect(screen.getByText('Falha no IPC')).toBeInTheDocument();
  });
});

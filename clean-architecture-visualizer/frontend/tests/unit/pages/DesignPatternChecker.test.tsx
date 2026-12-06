import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { SELECTED_ANTI_PATTERN_COLOR } from '@/lib/pattern-diagram';
import { mockPatternAnalyzerResponse } from '@/mocks/data/pattern-analyzer';
import { server } from '@/mocks/server';
import DesignPatternChecker from '@/pages/DesignPatternChecker';
import { fireEvent, render, screen, waitFor } from '../../test-utils';

const URL = '/api/design-patterns/analyze';

// The diagram's canvas (React Flow) needs this browser API, which jsdom lacks.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

// Records the pattern IDs of each analyze request.
const recordRequests = () => {
  const requests: string[][] = [];
  server.use(
    http.post(URL, async ({ request }) => {
      const body = (await request.json()) as { patternIds: string[] };
      requests.push(body.patternIds);
      return HttpResponse.json(mockPatternAnalyzerResponse);
    })
  );
  return requests;
};

describe('DesignPatternChecker', () => {
  it('analyzes as soon as the page opens', async () => {
    const requests = recordRequests();
    render(<DesignPatternChecker />);

    expect(await screen.findByText('Logger')).toBeInTheDocument();
    expect(requests).toEqual([['singleton', 'adapter', 'long-conditional']]);
  });

  it('lets users exclude Adapter from analysis', async () => {
    const requests = recordRequests();
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');

    const adapter = screen.getByRole('checkbox', { name: 'Adapter' });
    expect(adapter).toBeChecked();
    fireEvent.click(adapter);
    fireEvent.click(screen.getByRole('button', { name: 'reAnalyze' }));

    await waitFor(() => expect(requests).toEqual([
      ['singleton', 'adapter', 'long-conditional'],
      ['singleton', 'long-conditional'],
    ]));
  });

  it('highlights pattern members and opens on the pattern class code', async () => {
    render(<DesignPatternChecker />);

    const row = await screen.findByText('- instance: Logger {static}');
    expect(row).toHaveAttribute('data-tone', 'selected');
    expect(screen.getByText('+ log(String): void')).toHaveAttribute(
      'data-tone',
      'none'
    );
    expect(screen.getByText('public class Logger {')).toBeInTheDocument();
  });

  it('offers Long Conditional Statements as a pattern to analyze', async () => {
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');

    expect(
      screen.getByRole('checkbox', { name: 'Long Conditional Statements' })
    ).toBeChecked();
  });

  it('only analyzes again when Re-analyze is clicked', async () => {
    const requests = recordRequests();
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');

    const checkbox = screen.getByRole('checkbox', { name: 'Singleton' });
    fireEvent.click(checkbox);
    fireEvent.click(checkbox);
    expect(requests).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'reAnalyze' }));

    await waitFor(() => expect(requests).toHaveLength(2));
    // Re-checking Singleton moves it to the end, so the order can differ.
    expect(requests.map((ids) => [...ids].sort())).toEqual([
      ['adapter', 'long-conditional', 'singleton'],
      ['adapter', 'long-conditional', 'singleton'],
    ]);
  });

  it('blocks Re-analyze and shows an error until a pattern is selected', async () => {
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');
    const button = screen.getByRole('button', { name: 'reAnalyze' });
    const checkboxes = screen.getAllByRole('checkbox');

    for (const checkbox of checkboxes) fireEvent.click(checkbox);

    expect(button).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('noPatternSelected');

    fireEvent.click(checkboxes[0]);

    expect(button).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a clicked class in the Code tab', async () => {
    render(<DesignPatternChecker />);

    fireEvent.click(await screen.findByRole('button', { name: 'Report' }));

    expect(screen.getByText('public class Report {')).toBeInTheDocument();
  });

  it('explains the selected pattern in the Learn tab', async () => {
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');

    fireEvent.click(screen.getByRole('tab', { name: 'tabs.learn' }));

    expect(screen.getByText('Singleton?')).toBeInTheDocument();
    expect(
      screen.getByText('Ensures a class has only one instance.')
    ).toBeInTheDocument();
  });

  it('updates the Learn tab when another class is clicked', async () => {
    render(<DesignPatternChecker />);
    await screen.findByText('Logger');
    fireEvent.click(screen.getByRole('tab', { name: 'tabs.learn' }));
    expect(screen.getByText('Singleton?')).toBeInTheDocument();

    // Report takes part in no pattern, so Singleton must not stay explained.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }));

    expect(screen.queryByText('Singleton?')).not.toBeInTheDocument();
    expect(screen.getByText('learn.notInPattern')).toBeInTheDocument();

    // A plain member of a pattern class selects its class's pattern again.
    fireEvent.click(screen.getByRole('button', { name: '+ log(String): void' }));

    expect(screen.getByText('Singleton?')).toBeInTheDocument();
  });

  it('labels a detected anti-pattern in red instead of green', async () => {
    const [singleton] = mockPatternAnalyzerResponse.patternInstances;
    server.use(
      http.post(URL, () =>
        HttpResponse.json({
          ...mockPatternAnalyzerResponse,
          patternInstances: [
            {
              ...singleton,
              patternName: 'Long Conditional Statements',
              patternType: 'Anti-Pattern',
            },
          ],
        })
      )
    );
    render(<DesignPatternChecker />);

    const chip = await screen.findByRole('button', {
      name: /^Long Conditional Statements:/,
    });
    expect(chip).toHaveStyle({ backgroundColor: SELECTED_ANTI_PATTERN_COLOR });

    fireEvent.click(screen.getByRole('tab', { name: 'tabs.learn' }));

    expect(screen.getByText('Long Conditional Statements?')).toHaveStyle({
      backgroundColor: SELECTED_ANTI_PATTERN_COLOR,
    });
  });

  it('says so when no pattern is detected', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json({
          ...mockPatternAnalyzerResponse,
          patternInstances: [],
        })
      )
    );
    render(<DesignPatternChecker />);

    expect(await screen.findByText('noneDetected')).toBeInTheDocument();
  });

  it('hides the view toggle when no pattern instance collapses', async () => {
    recordRequests();
    render(<DesignPatternChecker />);

    expect(await screen.findByText('Logger')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'view.simplified' })
    ).not.toBeInTheDocument();
  });

  it('switches to the simplified diagram when an instance collapses', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json({
          ...mockPatternAnalyzerResponse,
          simplifiedClasses: [
            {
              ...mockPatternAnalyzerResponse.classes[0],
              fqn: 'circle:singleton-0',
              name: 'Singleton',
              kind: 'circle',
              simplifiedView: 'circle',
              members: [],
            },
            mockPatternAnalyzerResponse.classes[1],
          ],
          simplifiedRelationships: [],
        })
      )
    );
    render(<DesignPatternChecker />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'view.simplified' })
    );

    expect(
      await screen.findByTestId('class-circle:singleton-0')
    ).toBeInTheDocument();
  });

  it('shows the reason an analysis failed and can still re-analyze', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json({ error: 'java not found' }, { status: 500 })
      )
    );
    render(<DesignPatternChecker />);

    expect(await screen.findByText(/java not found/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'reAnalyze' })).toBeEnabled();
  });
});

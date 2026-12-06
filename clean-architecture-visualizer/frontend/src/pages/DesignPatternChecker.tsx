import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import axios from 'axios';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePatternAnalyzer } from '../actions/use-pattern-analyzer';
import { CodeLearnPanel } from '../components/PatternAnalyzer/CodeLearnPanel';
import {
  type SelectElement,
  UmlDiagram,
} from '../components/PatternAnalyzer/UmlDiagram';
import {
  AVAILABLE_PATTERNS,
  buildPatternDiagram,
  HIGHLIGHT_COLORS,
  type HighlightTone,
  instanceColor,
} from '../lib/pattern-diagram';

const LEGEND_TONES: HighlightTone[] = ['selected', 'unselected', 'antiPattern'];

/** Prefers the server's explanation, such as why Java failed. */
const errorDetail = (error: Error): string =>
  (axios.isAxiosError(error) && error.response?.data?.error) || error.message;

const DesignPatternChecker = () => {
  const { t } = useTranslation('patternAnalyzer');
  const [checkedPatternIds, setCheckedPatternIds] = useState(
    AVAILABLE_PATTERNS.map((pattern) => pattern.id)
  );
  // undefined selects the first instance; null selects none.
  const [selectedInstanceId, setSelectedInstanceId] = useState<
    string | null
  >();
  const [selectedClassFqn, setSelectedClassFqn] = useState<string>();
  const [simplified, setSimplified] = useState(false);

  // Runs as soon as the page opens; the button below runs it again.
  const { data, error, isFetching, refetch } =
    usePatternAnalyzer(checkedPatternIds);
  const noPatternChecked = checkedPatternIds.length === 0;

  const diagram = useMemo(
    () =>
      data &&
      buildPatternDiagram(
        data,
        selectedInstanceId,
        selectedClassFqn,
        simplified
      ),
    [data, selectedInstanceId, selectedClassFqn, simplified]
  );

  // The Learn tab always explains the detailed diagram, even while the
  // simplified one is on screen.
  const detailedDiagram = useMemo(
    () =>
      data &&
      buildPatternDiagram(data, selectedInstanceId, selectedClassFqn),
    [data, selectedInstanceId, selectedClassFqn]
  );

  // The simplified diagram only differs when some pattern collapses to a
  // circle; otherwise the toggle would switch between identical views.
  const hasSimplifiedView =
    data?.simplifiedClasses.some(
      (umlClass) => umlClass.simplifiedView !== undefined
    ) ?? false;

  const togglePattern = (patternId: string) => {
    setCheckedPatternIds((checked) =>
      checked.includes(patternId)
        ? checked.filter((id) => id !== patternId)
        : [...checked, patternId]
    );
  };

  const selectInstance = (instanceId: string, classFqn?: string) => {
    setSelectedInstanceId(instanceId);
    setSelectedClassFqn(classFqn);
  };

  // Clicking an element selects its class and one of its patterns, so the
  // Learn tab always explains what was clicked. The current pattern stays
  // selected if the element takes part in it; an element in no pattern
  // clears the selection rather than leaving the previous one showing.
  const selectElement = useCallback<SelectElement>((classFqn, instanceIds) => {
    setSelectedClassFqn(classFqn);
    setSelectedInstanceId((current) =>
      current && instanceIds.includes(current)
        ? current
        : (instanceIds[0] ?? null)
    );
  }, []);

  return (
    <Box
      sx={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1 }}
    >
      <Stack
        direction="row"
        spacing={2}
        useFlexGap
        sx={{ alignItems: 'center', flexWrap: 'wrap', px: 2, py: 1 }}
      >
        <Typography variant="h6" component="h1" sx={{ fontWeight: 800 }}>
          {t('title')}
        </Typography>

        {AVAILABLE_PATTERNS.map((pattern) => (
          <FormControlLabel
            key={pattern.id}
            label={pattern.name}
            control={
              <Checkbox
                size="small"
                color="default"
                checked={checkedPatternIds.includes(pattern.id)}
                onChange={() => togglePattern(pattern.id)}
              />
            }
          />
        ))}

        <Button
          variant="outlined"
          color="inherit"
          disabled={isFetching || noPatternChecked}
          onClick={() => refetch()}
        >
          {t('reAnalyze')}
        </Button>
        {isFetching && <CircularProgress size={20} />}

        {diagram && hasSimplifiedView && (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={simplified ? 'simplified' : 'detailed'}
            onChange={(_event, value) => {
              if (value) setSimplified(value === 'simplified');
            }}
            aria-label={t('view.label')}
          >
            <ToggleButton value="detailed">{t('view.detailed')}</ToggleButton>
            <ToggleButton value="simplified">
              {t('view.simplified')}
            </ToggleButton>
          </ToggleButtonGroup>
        )}

        {diagram && (
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
          >
            <Typography variant="body2">
              {diagram.patternInstances.length > 0
                ? t('detected')
                : t('noneDetected')}
            </Typography>
            {diagram.patternInstances.map((instance) => {
              const isSelected = instance.id === diagram.selectedInstance?.id;
              return (
                <Chip
                  key={instance.id}
                  size="small"
                  label={`${instance.patternName}: ${instance.classFqns.join(', ')}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    selectInstance(instance.id, instance.classFqns[0])
                  }
                  sx={{
                    color: 'text.primary',
                    bgcolor: instanceColor(instance, isSelected),
                  }}
                />
              );
            })}
          </Stack>
        )}

        <Stack direction="row" spacing={1.5} sx={{ ml: 'auto' }}>
          {LEGEND_TONES.map((tone) => (
            <Stack
              key={tone}
              direction="row"
              spacing={0.5}
              sx={{ alignItems: 'center' }}
            >
              <Box
                sx={{
                  width: 14,
                  height: 14,
                  borderRadius: 1,
                  bgcolor: HIGHLIGHT_COLORS[tone],
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              />
              <Typography variant="caption">{t(`legend.${tone}`)}</Typography>
            </Stack>
          ))}
        </Stack>
      </Stack>

      {noPatternChecked && (
        <Alert severity="error" sx={{ mx: 2, mb: 1 }}>
          {t('noPatternSelected')}
        </Alert>
      )}

      {error && (
        <Alert severity="error" sx={{ mx: 2, mb: 1 }}>
          {t('error')} {errorDetail(error)}
        </Alert>
      )}

      {diagram && (
        <Box
          sx={{
            display: 'flex',
            flex: 1,
            minHeight: 500,
            height: 'calc(100vh - 150px)',
            bgcolor: 'background.paper',
            borderTop: '2px solid',
            borderColor: 'text.primary',
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <UmlDiagram diagram={diagram} onSelect={selectElement} />
          </Box>
          <Box
            sx={{
              width: 380,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              borderLeft: '2px solid',
              borderColor: 'text.primary',
            }}
          >
            <CodeLearnPanel diagram={diagram} detailedDiagram={detailedDiagram} />
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default DesignPatternChecker;

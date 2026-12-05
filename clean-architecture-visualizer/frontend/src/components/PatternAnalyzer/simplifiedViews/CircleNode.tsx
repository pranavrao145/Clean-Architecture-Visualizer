import { Box } from '@mui/material';
import { Handle, type NodeProps, Position } from 'reactflow';
import { HIGHLIGHT_COLORS } from '../../../lib/pattern-analyzer-view-model';
import { SIMPLIFIED_VIEW_SPECS } from '../../../lib/simplified-views';
import { type ClassNodeData, hiddenHandleStyle } from '../nodeShared';

const { width, height } = SIMPLIFIED_VIEW_SPECS.circle;

// A collapsed pattern instance in the simplified diagram: one circle standing
// in for the group of classes it covers.
export const CircleNode = ({ data }: NodeProps<ClassNodeData>) => {
  const { box, isSelected, onSelect } = data;

  return (
    <Box
      component="button"
      data-testid={`class-${box.fqn}`}
      onClick={() => onSelect(box.fqn, box.patternInstanceIds)}
      sx={{
        all: 'unset',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        width,
        height,
        borderRadius: '50%',
        bgcolor:
          box.tone === 'none'
            ? 'background.paper'
            : HIGHLIGHT_COLORS[box.tone],
        border: isSelected ? '3px solid' : '2px solid',
        borderColor: 'text.primary',
        fontWeight: 700,
        textAlign: 'center',
        px: 1,
        cursor: 'grab',
        overflow: 'hidden',
        '&:focus-visible': { outline: '2px solid', outlineOffset: -2 },
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={hiddenHandleStyle}
      />
      {box.name}
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        style={hiddenHandleStyle}
      />
    </Box>
  );
};

import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard, type Arrow, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard'

type Props = {
  id: string
  fen: string
  orientation: 'white' | 'black'
  /** Return true if the move was accepted. */
  onMove: (from: string, to: string) => boolean
  lastMove?: { from: string; to: string } | null
  arrows?: Arrow[]
  extraStyles?: Record<string, React.CSSProperties>
  interactive?: boolean
}

const LAST_MOVE = 'rgba(255, 214, 10, 0.45)'

/** Chessboard with drag-and-drop and click-to-move, showing legal targets. */
export function Board({ id, fen, orientation, onMove, lastMove, arrows = [], extraStyles = {}, interactive = true }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => setSelected(null), [fen])

  const targets = useMemo(() => {
    if (!selected) return []
    try {
      return new Chess(fen).moves({ square: selected as never, verbose: true }).map((m) => m.to as string)
    } catch {
      return []
    }
  }, [fen, selected])

  const onPieceDrop = ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) =>
    interactive && targetSquare ? onMove(sourceSquare, targetSquare) : false

  const onSquareClick = ({ square, piece }: SquareHandlerArgs) => {
    if (!interactive) return
    if (selected && targets.includes(square)) {
      onMove(selected, square)
      setSelected(null)
      return
    }
    const turn = fen.split(' ')[1]
    if (piece && piece.pieceType[0] === turn) setSelected(square === selected ? null : square)
    else setSelected(null)
  }

  const squareStyles: Record<string, React.CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.from] = { background: LAST_MOVE }
    squareStyles[lastMove.to] = { background: LAST_MOVE }
  }
  for (const [sq, style] of Object.entries(extraStyles)) squareStyles[sq] = { ...squareStyles[sq], ...style }
  if (selected) squareStyles[selected] = { ...squareStyles[selected], background: 'rgba(47, 111, 214, 0.5)' }
  for (const t of targets) {
    squareStyles[t] = { ...squareStyles[t], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,0.28) 22%, transparent 24%)' }
  }

  return (
    <div className="board">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          onPieceDrop,
          onSquareClick,
          squareStyles,
          arrows,
          allowDragging: interactive,
          animationDurationInMs: 250,
          // Colors come from CSS variables so the board dims in night mode.
          lightSquareStyle: { backgroundColor: 'var(--sq-light)' },
          darkSquareStyle: { backgroundColor: 'var(--sq-dark)' },
          lightSquareNotationStyle: { color: 'var(--sq-dark)' },
          darkSquareNotationStyle: { color: 'var(--sq-light)' },
        }}
      />
    </div>
  )
}

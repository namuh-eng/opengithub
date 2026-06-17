#!/usr/bin/env bash
# cleanup_worktree.sh — Remove opengithub git worktrees and their branches.
#
# Usage: ./hack/cleanup_worktree.sh [--yes] <name> [<name> ...]
#   - no args: lists worktrees under $HOME/wt/opengithub
#   - one or more names: removes each in turn
#   - --yes: skip the "delete branch?" prompt and delete it

set -euo pipefail

REPO_BASE_NAME="$(basename "$(git rev-parse --show-toplevel)")"
WORKTREE_BASE_DIR="${OPENGITHUB_WORKTREE_BASE:-$HOME/wt/${REPO_BASE_NAME}}"
CURRENT_TOPLEVEL="$(git rev-parse --show-toplevel)"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

ASSUME_YES=0

list_worktrees() {
    echo -e "${YELLOW}Worktrees under ${WORKTREE_BASE_DIR}:${NC}"
    git worktree list | grep -E "^${WORKTREE_BASE_DIR}" || {
        echo "  (none)"
        return 1
    }
}

confirm() {
    local prompt="$1"
    if [ "$ASSUME_YES" = "1" ]; then
        return 0
    fi
    read -p "$prompt (y/N) " -n 1 -r
    echo ""
    [[ $REPLY =~ ^[Yy]$ ]]
}

cleanup_worktree() {
    local name="$1"
    local path="${WORKTREE_BASE_DIR}/${name}"

    # Robust lookup: directory exists AND git knows it as a worktree (exact match).
    if [ ! -d "$path" ] || ! git worktree list --porcelain | grep -qxF "worktree $path"; then
        echo -e "${RED}Error: no worktree at $path${NC}"
        echo ""
        list_worktrees || true
        exit 1
    fi

    # Refuse to remove the worktree we're currently inside.
    if [ "$CURRENT_TOPLEVEL" = "$path" ]; then
        echo -e "${RED}Error: refusing to remove the current worktree ($path)${NC}"
        echo "  cd elsewhere first, then re-run."
        exit 1
    fi

    # Detect the actual branch checked out in that worktree (don't assume it == $name).
    local branch
    branch="$(git -C "$path" rev-parse --abbrev-ref HEAD 2>/dev/null || echo "$name")"

    echo -e "${YELLOW}Removing worktree: $path${NC} ${YELLOW}(branch: ${branch})${NC}"

    # Warn on uncommitted changes.
    if [ -n "$(git -C "$path" status --porcelain 2>/dev/null || true)" ]; then
        echo -e "${YELLOW}  ! $path has uncommitted changes${NC}"
        if ! confirm "  Remove anyway?"; then
            echo "  aborted."
            exit 1
        fi
    fi

    # Warn on unpushed commits (only if an upstream is configured).
    if git -C "$path" rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
        local unpushed
        unpushed="$(git -C "$path" log --oneline '@{u}..HEAD' 2>/dev/null || true)"
        if [ -n "$unpushed" ]; then
            echo -e "${YELLOW}  ! $path has unpushed commits:${NC}"
            echo "$unpushed" | sed 's/^/      /'
            if ! confirm "  Remove anyway?"; then
                echo "  aborted."
                exit 1
            fi
        fi
    fi

    # Drop scratch caches before git removes the dir (faster, gives clear feedback).
    if [ -d "$path/.scratch" ]; then
        echo "  → removing .scratch/ (cargo-target, tmp)"
        rm -rf "$path/.scratch"
    fi

    if git worktree remove --force "$path"; then
        echo -e "${GREEN}  ✓ worktree removed${NC}"
    else
        echo -e "${RED}  ✗ git worktree remove failed${NC}"
        echo "  Try manually:"
        echo "    rm -rf $path && git worktree prune"
        exit 1
    fi

    echo ""
    if confirm "Delete branch '${branch}'?"; then
        # Try safe delete first; if it refuses (unmerged), confirm before force.
        if git branch -d "$branch" 2>/dev/null; then
            echo -e "${GREEN}  ✓ branch '${branch}' deleted${NC}"
        else
            echo -e "${YELLOW}  ! branch '${branch}' is unmerged or doesn't exist${NC}"
            if confirm "  Force-delete '${branch}' anyway?"; then
                if git branch -D "$branch" 2>/dev/null; then
                    echo -e "${GREEN}  ✓ branch '${branch}' force-deleted${NC}"
                else
                    echo -e "${YELLOW}  ! could not delete '${branch}' (may not exist)${NC}"
                fi
            else
                echo "  branch '${branch}' kept"
            fi
        fi
    else
        echo "  branch '${branch}' kept"
    fi

    git worktree prune
    echo ""
    echo -e "${GREEN}✅ Cleanup complete for ${name}${NC}"
}

# Parse flags.
names=()
for arg in "$@"; do
    case "$arg" in
        -y|--yes) ASSUME_YES=1 ;;
        -h|--help)
            sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo -e "${RED}Unknown flag: $arg${NC}" >&2
            exit 2
            ;;
        *) names+=("$arg") ;;
    esac
done

if [ "${#names[@]}" -eq 0 ]; then
    list_worktrees || exit 1
    echo ""
    echo "Usage: $0 [--yes] <worktree_name> [<worktree_name> ...]"
    exit 0
fi

for name in "${names[@]}"; do
    cleanup_worktree "$name"
done

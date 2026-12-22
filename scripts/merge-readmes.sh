#!/bin/sh
# Upstream has English in README.md and Chinese in README.zh-CN.md. Here they are README.en.md and
# README.md, so git merge takes upstream's English for a change to our Chinese. Run this during a
# sync, right after git merge --no-commit, to merge each into the file of its own language:
#
#   scripts/merge-readmes.sh plugins
#
# Git resolves both files or leaves them as conflicts, which git commit then waits for.
set -eu
folder=${1%/}
cd "$(git rev-parse --show-toplevel)"
base=$(git merge-base HEAD MERGE_HEAD)
stages() {
	printf '0 %040d\t%s\n' 0 "$folder/$2"
	printf '100644 %s 1\t%s\n' "$(git rev-parse "$base:$1")" "$folder/$2"
	printf '100644 %s 2\t%s\n' "$(git rev-parse "HEAD:$folder/$2")" "$folder/$2"
	printf '100644 %s 3\t%s\n' "$(git rev-parse "MERGE_HEAD:$1")" "$folder/$2"
}
git rm -fq --ignore-unmatch "$folder/README.zh-CN.md"
{
	stages README.md README.en.md
	stages README.zh-CN.md README.md
} | git update-index --index-info
git merge-index -o git-merge-one-file "$folder/README.en.md" "$folder/README.md"

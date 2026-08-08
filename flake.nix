# Sypher — Nix development shell.
#
# Provides Node.js, bun, and common helpers for developing Sypher on NixOS or
# with nix-direnv. Usage:
#
#   nix develop            # enter the shell (or direnv allow)
#
# Inside the shell you can run the usual commands: bun install, bun run dev,
# bun run build, bun run smoke.
{
  description = "Sypher — anonymous voice & text rooms (React + TanStack + Express + MySQL)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        devShells.default = pkgs.mkShell {
          buildInputs = with pkgs; [
            nodejs_20        # runtime for the Express + WS server
            bun              # package manager + test runner (bun.lock)
            mysql80          # local MySQL for dev (schema auto-applies on boot)
            mysql-client     # mysql CLI for inspecting the dev DB
            nodePackages.typescript
          ];

          shellHook = ''
            echo "sypher dev shell — node $(node --version), bun $(bun --version)"
            echo "run: bun install && bun run dev"
          '';
        };
      });
}

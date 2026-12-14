# Linux Hardware Q&A Assistant

A command-line assistant that answers questions about the hardware of the Linux machine on which it runs. It gathers system information through a small set of predefined tools and uses a locally running Ollama model to explain the results.

## Features

- Retrieves CPU, memory, storage, and PCI/GPU-related information using Linux system utilities.
- Uses a fixed tool allow-list rather than allowing the model to create arbitrary shell commands.
- Executes commands without a shell and returns parsed results to the assistant.
- Maintains conversation history so follow-up questions can use earlier context.
- Reports missing commands and permission errors instead of treating unavailable information as known.
- Provides a facts-only mode for inspecting the collected system data without an LLM-generated answer.

## Requirements

- Linux
- Node.js 22.6 or later
- Ollama installed and running locally
- An Ollama model that supports tool calling (the example below uses `qwen2.5:7b`)

## Setup and usage

Pull the example model:

```bash
ollama pull qwen2.5:7b
```

Start the assistant:

```bash
npm start
```

To use a different Ollama model, set `MODEL` when starting the application:

```bash
MODEL=your-model-name npm start
```

To display the raw hardware tool results without asking the model to interpret them:

```bash
npm start -- --facts
```

Run the automated tests:

```bash
npm test
```

## Project structure

```text
src/
  cli.ts       Command-line interface and Ollama communication
  agent.ts     Tool-calling loop and conversation history
  tools.ts     Allow-listed system tools and output parsing
test/
  agent.test.ts
  tools.test.ts
```

## Design and safety

The model selects from predefined tool names. The application maps those names to fixed system commands; it does not accept arbitrary command strings from the model. Commands are run without a shell, which prevents shell operators from being interpreted as command chaining.

Hardware command output is parsed before it is passed back to the model. If a command is unavailable or permission is denied, the error is returned as data so the assistant can explain the limitation. The application also includes a check intended to prevent the model from answering before hardware information has been retrieved.

When using a local Ollama model, prompts and hardware results are sent to the Ollama service on the same machine. This local setup avoids sending that information to a cloud model, provided the selected model and Ollama endpoint are local.

## RAM slot information and permissions

The `memory_slots` tool may require elevated permission to run `dmidecode`. If needed, an administrator can create a narrowly scoped sudoers rule with:

```bash
sudo visudo -f /etc/sudoers.d/hw-assistant
```

Add the following line, replacing `YOUR_USER` with the Linux username:

```text
YOUR_USER ALL=(root) NOPASSWD: /usr/sbin/dmidecode -t memory
```

The rule is intentionally restricted to the specified command and arguments. Confirm the path to `dmidecode` on the target distribution; if it differs, update the corresponding path in `src/tools.ts`. Without the permission, the assistant should report that the information could not be retrieved.

## Known limitations

- The initial tool-use check does not validate every factual claim or number in a generated answer. After a tool has run, a model may still answer a new topic without retrieving all the relevant information. Use `--facts` to inspect the raw results.
- Firmware may report maximum memory capacity incorrectly and may not identify soldered memory reliably.
- The system does not report the maximum capacity supported by an individual RAM module.
- Conversation history is retained for the duration of the session and grows as the conversation continues.
- Automated tests cover the tool and agent logic, but the project has not yet been verified with a real Ollama model on a physical Linux laptop. Hardware results can vary by distribution and device.

## Development note

AI-assisted tools were used during development. The implementation and test results should be independently reviewed and verified in the target Linux environment before relying on the assistant's output.

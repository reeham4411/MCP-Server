# The idea

## The problem

An AI model cannot call a web API by itself. It needs **tools**: named actions with a description and a list of inputs. The Model Context Protocol (MCP) is a standard way to offer tools to an AI, and an **MCP server** is the program that offers them.

Many APIs already come with a machine-readable description called an **OpenAPI spec**. So a program can read the spec and create the tools automatically. Several projects do this.

What is often left unanswered is: **can an AI actually use the tools it was given?** A tool can work perfectly and still be useless if its description is so vague that the AI picks the wrong one, or fills it in wrongly.

## A picture

| Restaurant | This project |
|---|---|
| Customer | The AI |
| Menu | The tools |
| Waiter | The MCP server |
| Kitchen | The API |

Other generators print a menu. This project also aims to check whether customers can order from it, and to reword the parts that confuse them.

## The plan

```mermaid
flowchart LR
  A[Read the spec] --> B[Make the tools] --> C[Let an AI use them] --> D[Score it] --> E[Fix weak descriptions] --> B
```

| Part | State |
|---|---|
| Read the spec | Done |
| Make the tools | Done |
| Let an AI use them, and score it | Next |
| Fix weak descriptions and measure again | Planned |
| Compare ways of offering very large APIs | Planned |

There are no benchmark results yet. They will be added here once they exist.

## Related work

- **AutoMCP** ([paper](https://arxiv.org/abs/2507.16044), version 4, April 2026) generated servers from 80 real specs. 76% of the sampled tools worked as generated, and 94.2% after automatic repair of the spec. This shows that specs are often faulty, and that repairing them helps.
- **RAG-MCP** ([paper](https://arxiv.org/abs/2505.03275)) showed the AI only the tools relevant to each request. It chose the right one 43.13% of the time, against 13.62% for the baseline. This shows that too many tools confuse an AI.

This project focuses on the step after a tool works: whether an AI chooses it and fills it in correctly, and whether better descriptions raise that score.

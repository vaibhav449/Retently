# Learning notes

Vaibhav's study notes written while building the project, in simple Hinglish: basics first, then depth, with examples from this repo. They explain _why_ the code is the way it is. They are not the specification: for that, see [../revision-engine/](../revision-engine/README.md) and [../build-plan.md](../build-plan.md).

| Folder                                                    | Topic                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [setup/](setup/README.md)                                 | The monorepo (workspaces, Turborepo, internal packages) and Docker (multi-stage builds, CI/CD, the VM)             |
| [rabbitmq/](rabbitmq/README.md)                           | RabbitMQ from the problem it solves to retries, parking lots and idempotency, ending with this project's blueprint |
| [rabbitmq-mentor-notes/](rabbitmq-mentor-notes/README.md) | The first two modules as a mentor-style course: queues, brokers, exchanges, bindings, channels                     |
| [realtime-token/](realtime-token/README.md)               | How the `/events` socket checks a signed token                                                                     |
| [scheduler/](scheduler/README.md)                         | Why we need a scheduler, and why it is a pure function                                                             |
| [record-review/](record-review/README.md)                 | `recordReview()`: one answer, one transaction                                                                      |
